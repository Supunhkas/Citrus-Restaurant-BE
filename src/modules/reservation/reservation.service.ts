import { randomBytes } from 'crypto';
import {
  Injectable,
  ConflictException,
  BadRequestException,
  NotFoundException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Reservation,
  ReservationDocument,
  ReservationStatus,
  ReservationType,
} from '../../schema/reservation/reservation.schema';
import { EmailService } from '../email/email.service';
import { UsersService } from '../users/users.service';
import { ActionTypeReservationDto } from './dto/actionDto';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { Counter, CounterDocument } from 'src/schema/counter/counter.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationsGateway } from '../notifications/notifications.gateway';
import { PaymentsService } from '../payments/payments.service';
import { PaymentStatus } from '../../schema/reservation/reservation.schema';
import { reservationEmailTemplates } from './reservation-email.template';
import { EventBusService } from 'src/common/utils/event-bus.service';
import { SettingsService } from '../settings/settings.service';

@Injectable()
export class ReservationService implements OnModuleInit {
  private readonly logger = new Logger(ReservationService.name);
  constructor(
    @InjectModel(Reservation.name)
    private readonly reservationModel: Model<ReservationDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,

    private readonly emailService: EmailService,

    private readonly usersService: UsersService,
    private readonly expoService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    private readonly paymentsService: PaymentsService,
    private readonly configService: ConfigService,
    private readonly eventBusService: EventBusService,
    private readonly settingsService: SettingsService,
  ) {}

  onModuleInit() {
    this.eventBusService.on('payment.success', async (data) => {
      await this.withRetry(
        () =>
          this.handlePaymentSuccess(
            data.reservationId,
            data.stripeSessionId,
            data.amountTotal ?? 0,
          ),
        `payment.success for reservation ${data.reservationId}`,
      );
    });
  }

  private async withRetry(
    fn: () => Promise<any>,
    label: string,
    attempts = 3,
  ): Promise<void> {
    for (let i = 1; i <= attempts; i++) {
      try {
        await fn();
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.error(
          `Attempt ${i}/${attempts} failed for [${label}]: ${message}`,
        );
        if (i < attempts) await new Promise((r) => setTimeout(r, 500 * i));
      }
    }
    this.logger.error(
      `All ${attempts} attempts failed for [${label}] — manual intervention required`,
    );
  }

  private generateConfirmationCode(): string {
    return randomBytes(5).toString('hex').toUpperCase();
  }

  private getAppName(): string {
    return this.configService.get<string>('app.name') || 'Citrus Restaurant';
  }

  // Deposit on/off, threshold and amount, buffet prices, opening hours and
  // capacity all come from the admin-editable RestaurantSettings document
  // (SettingsService) rather than env vars, so the owner can change them
  // without a redeploy.

  // Helper: Send Expo push notification to all admins
  private async notifyAdminsExpo(
    title: string,
    body: string,
    data?: Record<string, string>,
  ) {
    try {
      const tokens = await this.usersService.findAdminDeviceTokens();

      if (!tokens || tokens.length === 0) {
        this.logger.warn('No admin Expo push tokens found');
        return;
      }

      await this.expoService.sendMulticast(tokens, title, body, data);
    } catch (error) {
      this.logger.error('Error notifying admins via Expo', error);
    }
  }

  private async getNextSequence(name: string): Promise<number> {
    const updated = await this.counterModel.findOneAndUpdate(
      { name },
      { $inc: { seq: 1 } },
      { new: true, upsert: true },
    );
    return updated.seq;
  }

  //! Create a new reservation
  async createReservation(
    dto: CreateReservationDto,
    userId?: string,
  ): Promise<Reservation> {
    const reservationDate = new Date(dto.reservationDate);
    const now = new Date();
    // A date-only string like "2026-08-10" is parsed as UTC midnight, so
    // "now" must be normalized the same way — setHours() uses local time
    // and could reject a valid same-day booking (or let a past one through)
    // depending on the server's timezone relative to UTC.
    now.setUTCHours(0, 0, 0, 0); // Start of today, UTC

    // 1. Prevent past dates
    if (reservationDate < now) {
      throw new BadRequestException(
        'Cannot book a reservation for a past date',
      );
    }

    const settings = await this.settingsService.get();
    const dateStr =
      typeof dto.reservationDate === 'string'
        ? dto.reservationDate
        : new Date(dto.reservationDate).toISOString();

    // 1b. Must fall on an open day, inside a session's booking window
    const bookable = await this.settingsService.isBookable(
      dateStr,
      dto.reservationTime,
    );
    if (bookable.ok === false) {
      throw new BadRequestException(bookable.reason);
    }

    // 1c. Not further ahead than the advance-booking window
    const maxDate = new Date(now);
    maxDate.setUTCDate(
      maxDate.getUTCDate() + settings.reservations.advanceBookingDays,
    );
    if (reservationDate > maxDate) {
      throw new BadRequestException(
        `Reservations can only be made up to ${settings.reservations.advanceBookingDays} days in advance`,
      );
    }

    // 2. Limit guests per reservation
    const maxGuests = settings.reservations.maxGuests;
    if (dto.guests > maxGuests) {
      throw new BadRequestException(
        `Maximum guests per reservation is ${maxGuests}`,
      );
    }

    // 3. Prevent duplicate active reservations for same email/date/time
    //
    // NOTE (known limitation, not fixed here): this check-then-insert, and
    // the capacity aggregation below it, are both plain reads with no
    // transaction or unique constraint guarding the eventual save() — two
    // concurrent requests for the same slot can both pass both checks and
    // both insert. Closing this fully needs either a MongoDB
    // session/transaction (only viable if this deployment's MongoDB runs as
    // a replica set — standalone instances don't support multi-document
    // transactions) or a unique index added as a verified migration against
    // production data (a blind unique index could fail to build if
    // duplicate active reservations already exist). Neither is safe to do
    // without confirming the deployment topology and current data state
    // first, so this is left as a documented gap rather than guessed at.
    const existing = await this.reservationModel.findOne({
      email: dto.email,
      reservationDate: dto.reservationDate,
      reservationTime: dto.reservationTime,
      status: { $ne: ReservationStatus.REJECTED },
    });

    if (existing) {
      throw new ConflictException(
        'You already have an active reservation for this time slot',
      );
    }

    // 4. Capacity Check (max guests per time slot, from settings)
    const MAX_CAPACITY = settings.reservations.maxCapacityPerSlot;
    const currentBookings = await this.reservationModel.aggregate([
      {
        $match: {
          // aggregate() sends $match straight to MongoDB with no schema casting
          // (unlike find()/findOne()), so this must be a real Date, not the raw
          // request string, or it will never match the stored BSON Date and this
          // capacity check silently passes every time.
          reservationDate: new Date(dto.reservationDate),
          reservationTime: dto.reservationTime,
          status: {
            $in: [
              ReservationStatus.PENDING,
              ReservationStatus.CONFIRMED,
              ReservationStatus.APPROVED,
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          totalGuests: { $sum: '$guests' },
        },
      },
    ]);

    const totalGuests =
      currentBookings.length > 0 ? currentBookings[0].totalGuests : 0;
    if (totalGuests + dto.guests > MAX_CAPACITY) {
      throw new ConflictException(
        'Sorry, we are fully booked for this time slot. Please try another time.',
      );
    }

    const confirmationCode = this.generateConfirmationCode();
    const seq = await this.getNextSequence('reservationId');
    const reservationId = `RES-${seq.toString().padStart(6, '0')}`;
    const reservationType = dto.type ?? ReservationType.STANDARD;

    // Compute buffet pricing when applicable (day/session overrides, e.g.
    // Saturday dinner, come from settings)
    const pricePerPerson =
      reservationType === ReservationType.BUFFET
        ? await this.settingsService.getBuffetPrice(
            dateStr,
            dto.reservationTime,
          )
        : undefined;
    const buffetTotal =
      pricePerPerson !== undefined ? dto.guests * pricePerPerson : undefined;

    const reservation = new this.reservationModel({
      ...dto,
      reservationId,
      type: reservationType,
      pricePerPerson,
      buffetTotal,
      status: ReservationStatus.PENDING,
      notes: '',
      confirmationCode,
      userId: userId ? new Types.ObjectId(userId) : undefined,
    });
    await reservation.save();

    // Both types require a deposit above the configured guest threshold;
    // below it, no payment is needed.
    const requiresPayment = await this.settingsService.requiresDeposit(
      reservation.guests,
    );
    const paymentAmount = settings.reservations.depositAmount;

    if (requiresPayment) {
      const session = await this.paymentsService.createCheckoutSession(
        reservation._id.toString(),
        paymentAmount,
        reservation.email,
      );

      reservation.paymentStatus = PaymentStatus.PENDING;
      reservation.status = ReservationStatus.PAYMENT_PENDING;
      reservation.stripeSessionId = session.id;
      reservation.paymentAmount = paymentAmount;
      await reservation.save();

      return {
        ...reservation.toObject(),
        paymentRequired: true,
        stripeSessionUrl: session.url,
      } as any;
    }

    if (reservation.email) {
      try {
        const template = reservationEmailTemplates.confirmationCode(
          reservation.name,
          reservation.confirmationCode,
          this.getAppName(),
        );
        await this.emailService.sendEmail({
          to: reservation.email,
          subject: template.subject,
          html: template.html,
        });
      } catch (emailError: any) {
        this.logger.warn(
          `Failed to send confirmation code email to ${reservation.email}: ${emailError.message}`,
        );
      }
    }

    // The code is considered "issued" now, regardless of email outcome above —
    // this is what confirmReservation's expiry window is measured against.
    reservation.codeIssuedAt = new Date();
    await reservation.save();

    await this.notifyAdminsExpo(
      'New Reservation',
      `Reservation on ${new Date(reservation.reservationDate).toLocaleDateString()} ${reservation.reservationTime}`,
      {
        screen: 'reservation',
        _id: reservation._id.toString(),
      },
    );

    // Real-time WebSocket notification
    this.notificationsGateway.notifyNewReservation(reservation);

    return reservation;
  }

  //! Confirm a reservation
  async confirmReservation(confirmationCode: string): Promise<Reservation> {
    // Find by code regardless of status so we can give accurate error messages
    const reservation = await this.reservationModel.findOne({
      confirmationCode,
    });

    if (!reservation) {
      throw new ConflictException('Invalid confirmation code');
    }

    // Block confirmation while deposit payment is outstanding (check first, before status gate)
    if (reservation.status === ReservationStatus.PAYMENT_PENDING) {
      throw new ConflictException(
        'Deposit payment required before confirming reservation',
      );
    }

    if (reservation.status !== ReservationStatus.PENDING) {
      throw new ConflictException('Reservation is not pending');
    }

    // Extra safety: a reservation that was charged a deposit at creation must
    // have completed payment. Decided from the reservation itself, not the
    // current settings, so an admin toggling deposits on/off can't strand
    // reservations created under the other setting.
    if (
      reservation.paymentStatus === PaymentStatus.PENDING ||
      reservation.paymentStatus === PaymentStatus.FAILED
    ) {
      throw new ConflictException(
        'Deposit payment required before confirming reservation',
      );
    }

    // Time restriction: confirmation must be within 1 hour of the code being
    // issued. Falls back to createdAt for records saved before codeIssuedAt
    // existed, or in case it was somehow never set.
    const codeIssuedAt = reservation.codeIssuedAt || reservation.get('createdAt');
    if (codeIssuedAt) {
      const issuedTime = new Date(codeIssuedAt).getTime();
      const now = Date.now();
      const oneHour = 60 * 60 * 1000;
      if (now - issuedTime > oneHour) {
        throw new ConflictException(
          'Confirmation code expired. Please create a new reservation.',
        );
      }
    }

    reservation.status = ReservationStatus.CONFIRMED;

    await reservation.save();

    // Send confirmation email to user with reservation details
    if (reservation.email) {
      try {
        const template = reservationEmailTemplates.confirmed(
          reservation.name,
          reservation.reservationDate
            ? new Date(reservation.reservationDate).toLocaleDateString()
            : 'N/A',
          reservation.reservationTime || 'N/A',
          this.getAppName(),
        );
        await this.emailService.sendEmail({
          to: reservation.email,
          subject: template.subject,
          html: template.html,
        });
      } catch (emailError: any) {
        this.logger.warn(
          `Failed to send confirmed email to ${reservation.email}: ${emailError.message}`,
        );
      }
    }

    // Notify all admins
    await this.notifyAdminsExpo(
      'Reservation Confirmed',
      `${reservation.name} on ${reservation.reservationDate ? new Date(reservation.reservationDate).toLocaleDateString() : ''} has been confirmed.`,
      { screen: 'reservation', _id: reservation._id.toString() },
    );

    // Real-time WebSocket notification
    this.notificationsGateway.notifyReservationConfirmed(reservation);

    return reservation;
  }

  //! Get all reservations (paginated)
  async getReservations(
    userId?: Types.ObjectId,
    status?: ReservationStatus,
    startDate?: string,
    endDate?: string,
    search?: string,
    page = 1,
    limit = 50,
  ): Promise<{
    data: Reservation[];
    total: number;
    pages: number;
    page: number;
  }> {
    const filter: any = {};
    if (userId) filter.userId = userId;
    if (status) filter.status = status;
    if (startDate && endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      end.setUTCHours(23, 59, 59, 999);
      filter.reservationDate = { $gte: start, $lte: end };
    } else if (startDate) {
      filter.reservationDate = { $gte: new Date(startDate) };
    } else if (endDate) {
      const end = new Date(endDate);
      end.setUTCHours(23, 59, 59, 999);
      filter.reservationDate = { $lte: end };
    }

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escapedSearch, $options: 'i' } },
        { email: { $regex: escapedSearch, $options: 'i' } },
        { reservationId: { $regex: escapedSearch, $options: 'i' } },
      ];
    }

    const safePage = Number.isFinite(page) ? Math.max(1, page) : 1;
    const safeLimit = Number.isFinite(limit)
      ? Math.min(Math.max(1, limit), 100)
      : 50;
    const skip = (safePage - 1) * safeLimit;

    const [data, total] = await Promise.all([
      this.reservationModel
        .find(filter)
        .sort({ reservationDate: -1 })
        .skip(skip)
        .limit(safeLimit)
        .exec(),
      this.reservationModel.countDocuments(filter),
    ]);

    return { data, total, pages: Math.ceil(total / safeLimit), page: safePage };
  }

  //! Approve a reservation
  async approveReservation(reservationId: string): Promise<Reservation> {
    const reservation = await this.reservationModel.findById(reservationId);
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }
    if (reservation.status !== ReservationStatus.CONFIRMED) {
      throw new ConflictException(
        'Only confirmed reservations can be approved',
      );
    }
    reservation.status = ReservationStatus.APPROVED;

    await reservation.save();

    await this.notifyAdminsExpo(
      'Reservation Approved',
      `${reservation.name} on ${reservation.reservationDate ? new Date(reservation.reservationDate).toLocaleDateString() : ''} has been approved.`,
      { screen: 'reservation', _id: reservation._id.toString() },
    );

    if (reservation.email) {
      const template = reservationEmailTemplates.update(
        reservation.name,
        'APPROVED',
        reservation.reservationDate.toLocaleDateString(),
        this.getAppName(),
      );
      await this.emailService.sendEmail({
        to: reservation.email,
        subject: template.subject,
        html: template.html,
      });
    }

    return reservation;
  }

  //! Reject a reservation
  async rejectReservation(
    reservationId: string,
    dto: ActionTypeReservationDto,
  ): Promise<Reservation> {
    const reservation = await this.reservationModel.findById(reservationId);
    if (!reservation) {
      throw new NotFoundException('Reservation not found');
    }

    if (reservation.status !== ReservationStatus.CONFIRMED) {
      throw new ConflictException(
        'Only confirmed reservations can be rejected',
      );
    }

    reservation.status = ReservationStatus.REJECTED;
    reservation.notes = dto.reason;

    await reservation.save();

    // Notify all admins
    await this.notifyAdminsExpo(
      'Reservation Rejected',
      `Customer ${reservation.name} Reservation on ${reservation.reservationDate ? new Date(reservation.reservationDate).toLocaleDateString() : ''} has been rejected.`,
      { screen: 'reservation', _id: reservation._id.toString() },
    );
    // Send email to guest (if email exists)
    if (reservation.email) {
      const template = reservationEmailTemplates.update(
        reservation.name,
        'REJECTED',
        reservation.reservationDate.toLocaleDateString(),
        this.getAppName(),
        dto.reason,
      );
      await this.emailService.sendEmail({
        to: reservation.email,
        subject: template.subject,
        html: template.html,
      });
    }

    return reservation;
  }

  //! Resend confirmation
  async resendConfirmation(contact: string): Promise<{ message: string }> {
    const genericResponse = {
      message: 'If a pending reservation exists for that contact, a confirmation code has been resent.',
    };

    const reservation = await this.reservationModel.findOne({
      $or: [{ contactNumber: contact }, { email: contact }],
      status: ReservationStatus.PENDING,
    });
    if (!reservation) {
      // Always return the same generic outcome whether or not a match was
      // found, so callers can't enumerate contacts by probing this endpoint.
      return genericResponse;
    }

    if (reservation.email) {
      const template = reservationEmailTemplates.confirmationCode(
        reservation.name,
        reservation.confirmationCode,
        this.getAppName(),
      );
      await this.emailService.sendEmail({
        to: reservation.email,
        subject: template.subject,
        html: template.html,
      });
    }
    // TODO: Integrate SMS sending if required

    return genericResponse;
  }

  async handlePaymentSuccess(
    reservationId: string,
    stripeSessionId: string,
    amountTotal: number,
  ): Promise<Reservation> {
    const reservation = await this.reservationModel.findById(reservationId);

    if (!reservation) {
      throw new Error(`Reservation ${reservationId} not found`);
    }

    // Idempotency: skip if already processed
    if (reservation.paymentStatus === PaymentStatus.COMPLETED) {
      this.logger.warn(
        `Duplicate webhook for reservation ${reservationId} (session ${stripeSessionId}) — already processed`,
      );
      return reservation;
    }

    // Amount verification: Stripe uses cents
    const expectedCents = Math.round(reservation.paymentAmount * 100);
    if (amountTotal !== expectedCents) {
      this.logger.error(
        `Payment amount mismatch for reservation ${reservationId}: expected ${expectedCents} cents, got ${amountTotal} cents`,
      );
      throw new Error(
        `Payment amount mismatch for reservation ${reservationId}`,
      );
    }

    reservation.paymentStatus = PaymentStatus.COMPLETED;
    reservation.status = ReservationStatus.PENDING;
    reservation.stripeSessionId = stripeSessionId;
    // The confirmation code is only emailed once payment clears (below), so
    // the confirmReservation expiry window starts now, not at creation time.
    reservation.codeIssuedAt = new Date();
    await reservation.save();

    this.logger.log(
      `Reservation ${reservationId} marked as paid. Status is now PENDING.`,
    );

    // 1. Send confirmation email to user with confirmation code
    if (reservation.email) {
      const template = reservationEmailTemplates.confirmationCode(
        reservation.name,
        reservation.confirmationCode,
        this.getAppName(),
      );
      await this.emailService.sendEmail({
        to: reservation.email,
        subject: template.subject,
        html: template.html,
      });
    }

    // 2. Notify all admins via Expo push notification
    await this.notifyAdminsExpo(
      'New Reservation (Deposit Paid)',
      `Reservation on ${new Date(reservation.reservationDate).toLocaleDateString()} ${reservation.reservationTime} by ${reservation.name}`,
      {
        screen: 'reservation',
        _id: reservation._id.toString(),
      },
    );

    // 3. Real-time WebSocket notification for admin dashboard
    this.notificationsGateway.notifyNewReservation(reservation);

    return reservation;
  }
}

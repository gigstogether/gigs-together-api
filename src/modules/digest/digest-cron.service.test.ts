import { ConfigService } from '@nestjs/config';
import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { AlertSeverity } from '@modules/alerting/alert-delivery';
import {
  AlertingService,
  AlertLogLevel,
} from '@modules/alerting/alerting.service';
import { DigestCronService } from './digest-cron.service';
import { DigestDeliveryError } from './digest-delivery';
import {
  DigestService,
  DIGEST_POST_CRON_EXPRESSION,
  DIGEST_POST_TIMEZONE,
} from './digest.service';

describe('DigestCronService', () => {
  const createPostIfEligibleMock =
    vi.fn<DigestService['createPostIfEligible']>();
  const reportFailureBestEffortMock =
    vi.fn<AlertingService['reportFailureBestEffort']>();

  async function createService(flag?: string): Promise<DigestCronService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DigestCronService,
        {
          provide: ConfigService,
          useValue: {
            get: (name: string) =>
              name === 'WEEKLY_DIGEST_AUTO_POST_ENABLED' ? flag : undefined,
          },
        },
        {
          provide: DigestService,
          useValue: {
            createPostIfEligible: createPostIfEligibleMock,
          },
        },
        {
          provide: AlertingService,
          useValue: {
            reportFailureBestEffort: reportFailureBestEffortMock,
          },
        },
      ],
    }).compile();

    return module.get(DigestCronService);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    createPostIfEligibleMock.mockResolvedValue(undefined);
    reportFailureBestEffortMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should reject initialization when the automatic posting flag is invalid', async () => {
    await expect(createService('invalid')).rejects.toThrow(
      new Error('WEEKLY_DIGEST_AUTO_POST_ENABLED must be a boolean.'),
    );
  });

  describe('onModuleInit', () => {
    it('should skip startup catch-up when automatic posting is disabled', async () => {
      const cronService = await createService('false');

      cronService.onModuleInit();

      expect(createPostIfEligibleMock).not.toHaveBeenCalled();
    });

    it('should check eligibility once when the flag is unset', async () => {
      const cronService = await createService();

      cronService.onModuleInit();

      expect(createPostIfEligibleMock).toHaveBeenCalledTimes(1);
    });

    it('should contain a failed startup catch-up without an unhandled rejection', async () => {
      const cronService = await createService('true');
      const startupFailure = new DigestDeliveryError({
        message:
          'Telegram weekly digest send failed: Bad Request: chat not found',
        cause: new Error('Request failed with status code 400'),
        provider: 'telegram',
        providerOperation: 'sendMediaGroup',
        status: 400,
        code: 'ERR_BAD_REQUEST',
        providerErrorCode: 400,
        providerDescription: 'Bad Request: chat not found',
      });
      createPostIfEligibleMock.mockRejectedValueOnce(startupFailure);

      cronService.onModuleInit();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });

      expect(reportFailureBestEffortMock).toHaveBeenCalledWith({
        alert: {
          code: 'weeklyDigestPostFailed',
          severity: AlertSeverity.Warning,
          summary: 'Weekly digest post failed.',
          attributes: {
            operation: 'createWeeklyDigestPost',
            trigger: 'startupCatchUp',
            cronExpression: DIGEST_POST_CRON_EXPRESSION,
            timeZone: DIGEST_POST_TIMEZONE,
            deliveryProvider: 'telegram',
            providerOperation: 'sendMediaGroup',
            status: 400,
            code: 'ERR_BAD_REQUEST',
            providerErrorCode: 400,
            providerDescription: 'Bad Request: chat not found',
          },
        },
        error: startupFailure,
        logContext: DigestCronService.name,
        logNote:
          'Startup weekly digest catch-up failed; application will continue running',
        logLevel: AlertLogLevel.Error,
        isStackTraceIncluded: false,
      });
    });
  });

  describe('createWeeklyDigestPostScheduled', () => {
    it('should skip the scheduled check when automatic posting is disabled', async () => {
      const cronService = await createService('false');

      await cronService.createWeeklyDigestPostScheduled();

      expect(createPostIfEligibleMock).not.toHaveBeenCalled();
    });

    it('should check eligibility when the flag is blank', async () => {
      const cronService = await createService('  ');

      await cronService.createWeeklyDigestPostScheduled();

      expect(createPostIfEligibleMock).toHaveBeenCalledTimes(1);
    });

    it('should report and preserve a scheduled digest failure', async () => {
      const cronService = await createService('true');
      const scheduledFailure = new Error('Digest send failed');
      createPostIfEligibleMock.mockRejectedValueOnce(scheduledFailure);

      await expect(cronService.createWeeklyDigestPostScheduled()).rejects.toBe(
        scheduledFailure,
      );
      expect(reportFailureBestEffortMock).toHaveBeenCalledWith({
        alert: {
          code: 'weeklyDigestPostFailed',
          severity: AlertSeverity.Warning,
          summary: 'Weekly digest post failed.',
          attributes: {
            operation: 'createWeeklyDigestPost',
            trigger: 'scheduled',
            cronExpression: DIGEST_POST_CRON_EXPRESSION,
            timeZone: DIGEST_POST_TIMEZONE,
          },
        },
        error: scheduledFailure,
        logContext: DigestCronService.name,
        logNote: 'Scheduled weekly digest post failed',
        logLevel: AlertLogLevel.Error,
        isStackTraceIncluded: true,
      });
    });
  });
});

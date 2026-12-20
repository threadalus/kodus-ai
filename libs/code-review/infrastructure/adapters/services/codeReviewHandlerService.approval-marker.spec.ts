import { AutomationStatus } from '@libs/automation/domain/automation/enum/automation-status';
import { PlatformType } from '@libs/core/domain/enums/platform-type.enum';
import {
    RISK_ASSESSMENT_FAILED_REASON,
    SUMMARY_GENERATION_FAILED_REASON,
} from '@libs/code-review/pipeline/constants/error-reasons';
import { CodeReviewHandlerService } from './codeReviewHandlerService.service';

const run = async (errors: unknown[], pipelineResult: object = {}) => {
    const execute = jest.fn(async (context) => ({
        ...context,
        lastAnalyzedCommit: { sha: 'head' },
        errors,
        ...pipelineResult,
    }));
    const handler = new CodeReviewHandlerService(
        { getPipeline: () => ({ execute }) } as any,
        {
            addReactionToPR: jest.fn(),
            removeReactionsFromPR: jest.fn(),
        } as any,
        {
            findByKey: jest
                .fn()
                .mockResolvedValue({ configValue: 'already-captured' }),
        } as any,
        {} as any,
        {} as any,
        {} as any,
        { consumeTrialReviewCreditOnSuccess: jest.fn() } as any,
    );

    return handler.handlePullRequest(
        { organizationId: 'org', teamId: 'team' },
        { id: 'repo', name: 'repo' },
        'main',
        { number: 1 },
        PlatformType.GITHUB,
        'automation',
        'automation',
        'opened',
        'execution',
    );
};

/**
 * The automation stores only what the handler returns, and the approval cron
 * only sees the execution status. A summary-only partial review therefore has
 * to carry its "does not block approval" answer out of the handler (#2408).
 */
describe('CodeReviewHandlerService — reviewApprovalBlocked', () => {
    const partialError = (reason: string) => [
        {
            stage: 'FinishCommentsStage',
            error: new Error('auxiliary stage failed'),
            severity: 'partial',
            metadata: { reason },
        },
    ];

    it('reports a summary-only partial review as not blocking approval', async () => {
        const result = (await run(
            partialError(SUMMARY_GENERATION_FAILED_REASON),
        )) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.PARTIAL_ERROR);
        expect(result.reviewApprovalBlocked).toBe(false);
    });

    it('reports a risk-assessment partial error as blocking', async () => {
        const result = (await run(
            partialError(RISK_ASSESSMENT_FAILED_REASON),
        )) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.PARTIAL_ERROR);
        expect(result.reviewApprovalBlocked).toBe(true);
    });

    it('leaves the marker off a run that reported no errors', async () => {
        const result = (await run([])) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.SUCCESS);
        expect(result).not.toHaveProperty('reviewApprovalBlocked');
    });
});

describe('CodeReviewHandlerService — undelivered review comments', () => {
    it.each([
        ['lineComments', 'failed', 'partial'],
        ['lineComments', 'failed_lines_mismatch', 'partial'],
        ['prLevelCommentResults', 'failed', 'partial'],
        ['prLevelCommentResults', 'failed_lines_mismatch', 'partial'],
        ['lineComments', 'failed', 'total'],
        ['lineComments', 'failed_lines_mismatch', 'total'],
        ['prLevelCommentResults', 'failed', 'total'],
        ['prLevelCommentResults', 'failed_lines_mismatch', 'total'],
    ] as const)(
        'records PARTIAL_ERROR when %s has a %s %s delivery failure',
        async (channel, deliveryStatus, kind) => {
            const failed = {
                comment: { body: 'never posted' },
                deliveryStatus,
            };
            const sent = {
                comment: { body: 'posted' },
                deliveryStatus: 'sent',
            };
            const result = (await run([], {
                [channel]: kind === 'partial' ? [sent, failed] : [failed],
            })) as any;

            expect(result.statusInfo.status).toBe(
                AutomationStatus.PARTIAL_ERROR,
            );
            expect(result.statusInfo.message).toContain(
                '1 review comment(s) could not be posted',
            );
            expect(result.reviewApprovalBlocked).toBe(true);
        },
    );

    it('blocks approval when a summary-only partial error co-occurs with an undelivered comment', async () => {
        const result = (await run(
            [
                {
                    stage: 'FinishCommentsStage',
                    error: new Error('auxiliary stage failed'),
                    severity: 'partial',
                    metadata: { reason: SUMMARY_GENERATION_FAILED_REASON },
                },
            ],
            {
                lineComments: [
                    {
                        comment: { body: 'never posted' },
                        deliveryStatus: 'failed',
                    },
                ],
            },
        )) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.PARTIAL_ERROR);
        expect(result.reviewApprovalBlocked).toBe(true);
    });

    it('keeps ERROR when a critical pipeline error co-occurs with undelivered comments', async () => {
        const result = (await run([{ severity: 'critical' }], {
            lineComments: [
                { comment: { body: 'never posted' }, deliveryStatus: 'failed' },
            ],
        })) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.ERROR);
    });
});

describe('CodeReviewHandlerService — readiness after a rebase that changed nothing (#2896)', () => {
    const rebasedHumanReview = {
        headSha: 'rebased',
        baseSha: 'base',
        reason: 'Automatic approval is disabled.',
    };

    it('returns the clean review moved to the rebased head on the skip', async () => {
        const result = (await run([], {
            statusInfo: { status: AutomationStatus.SKIPPED, message: 'x' },
            rebasedHumanReview,
        })) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.SKIPPED);
        expect(result.humanReview).toEqual(rebasedHumanReview);
    });

    it('ignores it on a run that did not skip', async () => {
        const result = (await run([{ severity: 'critical' }], {
            rebasedHumanReview,
        })) as any;

        expect(result.statusInfo.status).toBe(AutomationStatus.ERROR);
        expect(result.humanReview).toBeUndefined();
    });
});

import { DeliveryStatus } from '@libs/platformData/domain/pullRequests/enums/deliveryStatus.enum';
import {
    countUndeliveredReviewComments,
    undeliveredReviewCommentsReason,
} from './undelivered-review-comments';

describe('countUndeliveredReviewComments', () => {
    it('counts FAILED and FAILED_LINES_MISMATCH across file and PR comments', () => {
        expect(
            countUndeliveredReviewComments(
                [
                    { deliveryStatus: DeliveryStatus.SENT },
                    { deliveryStatus: DeliveryStatus.FAILED },
                    { deliveryStatus: DeliveryStatus.FAILED_LINES_MISMATCH },
                    { deliveryStatus: DeliveryStatus.NOT_SENT },
                ],
                [{ deliveryStatus: DeliveryStatus.FAILED }],
            ),
        ).toBe(3);
    });

    it('returns 0 when every comment was delivered or never attempted', () => {
        expect(
            countUndeliveredReviewComments(
                [{ deliveryStatus: DeliveryStatus.SENT }],
                [{ deliveryStatus: DeliveryStatus.NOT_SENT }],
            ),
        ).toBe(0);
    });
});

describe('undeliveredReviewCommentsReason', () => {
    it('names how many comments could not be posted', () => {
        expect(undeliveredReviewCommentsReason(2)).toBe(
            '2 review comment(s) could not be posted',
        );
    });
});

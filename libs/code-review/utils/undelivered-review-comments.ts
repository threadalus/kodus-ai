import { DeliveryStatus } from '@libs/platformData/domain/pullRequests/enums/deliveryStatus.enum';

type DeliverableComment = {
    deliveryStatus?: string;
} | null;

/** File-level and PR-level comments the platform refused to post. */
export function countUndeliveredReviewComments(
    ...results: Array<ReadonlyArray<DeliverableComment> | undefined>
): number {
    return results
        .flat()
        .filter(
            (comment) =>
                comment?.deliveryStatus === DeliveryStatus.FAILED ||
                comment?.deliveryStatus ===
                    DeliveryStatus.FAILED_LINES_MISMATCH,
        ).length;
}

export function undeliveredReviewCommentsReason(count: number): string {
    return `${count} review comment(s) could not be posted`;
}

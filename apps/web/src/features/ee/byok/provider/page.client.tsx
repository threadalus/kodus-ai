"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@components/ui/button";
import { Page } from "@components/ui/page";
import { toast } from "@components/ui/toaster/use-toast";
import {
    createOrUpdateOrganizationParameter,
    getBYOK,
    type LLMConfigStatus,
} from "@services/organizationParameters/fetch";
import { OrganizationParametersConfigKey } from "@services/parameters/types";
import { hashKey } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import { revalidateServerSidePath } from "src/core/utils/revalidate-server-side";

import { buildByokBlob } from "../_components/byok-write";
import { pickProbeModel } from "../_components/pick-probe-model";
import { RotatePanel } from "../_components/rotate-panel";
import { PROVIDER_LABELS } from "../_data/provider-labels";
import type { BYOKConfig } from "../_types";
import { credentialDisplayName, isEditableCredential } from "../_utils";

/**
 * Routed provider-credential editor — the sibling of the routed model editor
 * (`/byok/manual`). Both live on their OWN page so they share the exact same
 * shell: a big `Page.Title` + back arrow + description, with no BYOK tabs above.
 * (Editing a provider used to render inline under the Providers tab, which could
 * never match the model editor's full-page header — hence the split.)
 */
export function ByokProviderPageClient({
    existing,
    credentialId,
}: {
    existing: BYOKConfig | null | undefined;
    credentialId?: string;
    llmConfigStatus?: LLMConfigStatus | null;
}) {
    const router = useRouter();

    const credential = credentialId
        ? existing?.credentials.find(
              (c) => c.id === credentialId && isEditableCredential(c),
          )
        : undefined;

    // Probe what routing actually runs, not whatever sits first in the array —
    // see pickProbeModel for why the accidental pick could block a rotation.
    const probeModelId = pickProbeModel(existing, credential);

    // Credential gone (deleted in another tab, or a hand-edited URL): don't render
    // a broken form — show the way back instead.
    if (!credential) {
        return (
            <Page.Root>
                <Page.Header>
                    <Page.TitleContainer>
                        <div className="flex items-center gap-3">
                            <Link href="/byok">
                                <Button
                                    size="icon-xs"
                                    variant="cancel"
                                    aria-label="Back to providers">
                                    <ArrowLeftIcon />
                                </Button>
                            </Link>
                            <Page.Title className="text-balance">
                                Provider not found
                            </Page.Title>
                        </div>
                        <Page.Description className="text-pretty">
                            This provider is no longer connected. Go back to
                            pick another.
                        </Page.Description>
                    </Page.TitleContainer>
                </Page.Header>
            </Page.Root>
        );
    }

    const providerLabel =
        PROVIDER_LABELS[credential.provider] ?? credential.provider;

    const goBack = () => router.push("/byok");

    return (
        <Page.Root>
            <Page.Header>
                <Page.TitleContainer>
                    <div className="flex items-center gap-3">
                        <Link href="/byok">
                            <Button
                                size="icon-xs"
                                variant="cancel"
                                aria-label="Back to providers">
                                <ArrowLeftIcon />
                            </Button>
                        </Link>
                        <Page.Title className="text-balance wrap-anywhere">
                            Edit{" "}
                            {credentialDisplayName(credential) ?? providerLabel}
                        </Page.Title>
                    </div>
                    <Page.Description className="text-pretty">
                        Leave the secret fields blank to keep the current
                        credentials.
                    </Page.Description>
                </Page.TitleContainer>
            </Page.Header>

            <Page.Content>
                <RotatePanel
                    credential={credential}
                    probeModelId={probeModelId}
                    onCancel={goBack}
                    onSave={async (edit) => {
                        try {
                            const fresh = await getBYOK();
                            const current = fresh?.credentials.find(
                                (c) => c.id === credential.id,
                            );
                            if (
                                !fresh ||
                                !current ||
                                hashKey([current]) !== hashKey([credential])
                            ) {
                                toast({
                                    variant: "danger",
                                    title: "This connection changed",
                                    description:
                                        "Refresh the page before editing it again.",
                                });
                                return;
                            }
                            await createOrUpdateOrganizationParameter(
                                OrganizationParametersConfigKey.BYOK_CONFIG,
                                buildByokBlob(fresh, edit),
                            );
                            toast({
                                variant: "success",
                                title: "Provider updated",
                            });
                            await revalidateServerSidePath("/byok");
                            router.push("/byok");
                        } catch {
                            toast({
                                variant: "danger",
                                title: "Couldn't save",
                                description: "Something went wrong. Try again.",
                            });
                        }
                    }}
                />
            </Page.Content>
        </Page.Root>
    );
}

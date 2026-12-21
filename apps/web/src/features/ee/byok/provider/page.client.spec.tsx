/** @jest-environment jsdom */
import "@testing-library/jest-dom";

import { toast } from "@components/ui/toaster/use-toast";
import {
    createOrUpdateOrganizationParameter,
    getBYOK,
    testBYOKModel,
} from "@services/organizationParameters/fetch";
import { OrganizationParametersConfigKey } from "@services/parameters/types";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { BYOKConfig } from "../_types";
import { ByokProviderPageClient } from "./page.client";

jest.mock("next/navigation", () => ({
    useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("src/core/utils/revalidate-server-side", () => ({
    revalidateServerSidePath: jest.fn(),
}));
jest.mock("@components/ui/toaster/use-toast", () => ({ toast: jest.fn() }));
jest.mock("@services/organizationParameters/fetch", () => ({
    createOrUpdateOrganizationParameter: jest.fn(),
    getBYOK: jest.fn(),
    testBYOKModel: jest.fn(async () => ({ ok: true, latencyMs: 1 })),
}));
jest.mock("@services/organizationParameters/hooks", () => ({
    useSuspenseGetLLMProviders: () => ({
        providers: [
            { id: "openai", requiresApiKey: true },
            {
                id: "openai_compatible",
                requiresApiKey: true,
                requiresBaseUrl: true,
            },
            {
                id: "anthropic_compatible",
                requiresApiKey: true,
                requiresBaseUrl: true,
            },
        ],
    }),
    useModelCapabilities: () => ({ data: undefined }),
}));

const gateway = {
    id: "a",
    provider: "openai_compatible",
    apiKey: "",
    settings: { baseURL: "https://open.example.com/v1" },
};
const namedGateway = { ...gateway, displayName: "OpenCode" };
const anthropic = {
    id: "b",
    provider: "anthropic_compatible",
    apiKey: "",
    settings: { baseURL: "https://anthropic.example.com", futureKnob: 7 },
};
const openai = { id: "c", provider: "openai", apiKey: "" };
const existing: BYOKConfig = {
    version: 2,
    credentials: [
        { ...namedGateway, apiKey: "sk...abc" },
        { ...anthropic, apiKey: "sk...def" },
        { ...openai, apiKey: "sk...ghi" },
    ],
    models: [
        { id: "m1", credentialId: "a", model: "gpt-5" },
        { id: "m2", credentialId: "b", model: "claude-sonnet" },
        { id: "m3", credentialId: "c", model: "gpt-5-mini" },
    ],
    routing: { defaultModelId: "m1", fallbackModelId: "m2" },
};

beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getBYOK).mockResolvedValue(existing);
});

it.each([
    {
        title: "OpenCode",
        credential: namedGateway,
        value: "   ",
        expected: [{ ...gateway, displayName: "" }, anthropic, openai],
    },
    {
        title: "Anthropic-compatible",
        credential: anthropic,
        value: "  OpenCode  ",
        expected: [
            namedGateway,
            { ...anthropic, displayName: "OpenCode" },
            openai,
        ],
    },
    {
        title: "OpenAI",
        credential: openai,
        value: "Meta Muse",
        expected: [
            namedGateway,
            anthropic,
            { ...openai, displayName: "Meta Muse" },
        ],
    },
])(
    "edits only the display name of $title and tests its stored key",
    async ({ title, credential, value, expected }) => {
        render(
            <ByokProviderPageClient
                existing={existing}
                credentialId={credential.id}
            />,
        );
        expect(screen.getByText(`Edit ${title}`)).toBeVisible();
        const name = screen.getByLabelText(/display name/i);
        expect(name).toHaveValue(
            "displayName" in credential ? credential.displayName : "",
        );
        fireEvent.change(name, { target: { value } });
        fireEvent.click(screen.getByRole("button", { name: /save/i }));

        await waitFor(() =>
            expect(createOrUpdateOrganizationParameter).toHaveBeenCalledWith(
                OrganizationParametersConfigKey.BYOK_CONFIG,
                { ...existing, credentials: expected },
            ),
        );
        expect(testBYOKModel).toHaveBeenCalledWith(
            expect.objectContaining({
                credentialId: credential.id,
                provider: credential.provider,
            }),
        );
    },
);

it("keeps newer routing and other connection names when saving a rename", async () => {
    const routing = { defaultModelId: "m3" };
    const updated = { ...namedGateway, displayName: "Updated elsewhere" };
    jest.mocked(getBYOK).mockResolvedValueOnce({
        ...existing,
        routing,
        credentials: [updated, ...existing.credentials.slice(1)],
    });
    render(<ByokProviderPageClient existing={existing} credentialId="c" />);
    fireEvent.change(screen.getByLabelText(/display name/i), {
        target: { value: "Meta Muse" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() =>
        expect(createOrUpdateOrganizationParameter).toHaveBeenCalledWith(
            OrganizationParametersConfigKey.BYOK_CONFIG,
            {
                ...existing,
                routing,
                credentials: [
                    updated,
                    anthropic,
                    { ...openai, displayName: "Meta Muse" },
                ],
            },
        ),
    );
});

it.each([
    { reason: "configuration missing", fresh: undefined },
    { reason: "connection deleted", fresh: { ...existing, credentials: [] } },
    {
        reason: "connection renamed",
        fresh: {
            ...existing,
            credentials: [
                { ...existing.credentials[0], displayName: "Renamed" },
            ],
        },
    },
])("refuses a stale save when the $reason", async ({ fresh }) => {
    jest.mocked(getBYOK).mockResolvedValueOnce(fresh);
    render(<ByokProviderPageClient existing={existing} credentialId="a" />);
    fireEvent.change(screen.getByLabelText(/display name/i), {
        target: { value: "New name" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    await waitFor(() =>
        expect(toast).toHaveBeenCalledWith(
            expect.objectContaining({
                variant: "danger",
                title: "This connection changed",
            }),
        ),
    );
    expect(createOrUpdateOrganizationParameter).not.toHaveBeenCalled();
});

it("still blocks a rename when the stored credential fails its test", async () => {
    jest.mocked(testBYOKModel).mockResolvedValueOnce({
        ok: false,
        code: "auth",
        latencyMs: 1,
        message: "Invalid API key",
    });
    render(<ByokProviderPageClient existing={existing} credentialId="b" />);
    fireEvent.change(screen.getByLabelText(/display name/i), {
        target: { value: "OpenCode" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("Invalid API key")).toBeVisible();
    expect(createOrUpdateOrganizationParameter).not.toHaveBeenCalled();
});

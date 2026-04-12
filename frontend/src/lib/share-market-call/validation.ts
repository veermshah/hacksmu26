import { z } from "zod";

const e164Regex = /^\+[1-9]\d{1,14}$/;

const marketContextSchema = z.object({
    marketId: z.string().min(1, "marketId is required"),
    title: z.string().min(1, "title is required"),
    description: z.string().optional(),
    category: z.string().optional(),
    endTime: z.string().optional(),
    odds: z.string().optional(),
    url: z.string().optional(),
});

export const shareMarketCallRequestSchema = z.object({
    phoneNumber: z
        .string()
        .trim()
        .regex(e164Regex, "phoneNumber must be valid E.164 (example: +12145551234)"),
    market: marketContextSchema,
});

export function isValidE164PhoneNumber(value: string) {
    return e164Regex.test(value.trim());
}

export function parseShareMarketCallRequest(input: unknown) {
    return shareMarketCallRequestSchema.safeParse(input);
}

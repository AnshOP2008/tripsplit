import { z } from "zod";

/** What the AI may propose for an expense. Everything optional; the user reviews it in the form. */
export const ParsedExpenseSchema = z.object({
  title: z.string().max(80).optional().catch(undefined),
  amount: z.coerce.number().positive().max(1e9).optional().catch(undefined),
  currency: z.string().length(3).toUpperCase().optional().catch(undefined),
  category: z
    .enum(["stay", "food", "transport", "activities", "shopping", "other"])
    .optional()
    .catch(undefined),
  paidBy: z.string().max(40).optional().catch(undefined),
  splitWith: z.array(z.string().max(40)).max(30).optional().catch(undefined),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  notes: z.string().max(300).optional().catch(undefined),
});
export type ParsedExpense = z.infer<typeof ParsedExpenseSchema>;

export const SuggestionSchema = z.object({
  summary: z.string().max(400).catch(""),
  bestTime: z.string().max(200).optional().catch(undefined),
  mustSee: z
    .array(z.object({ name: z.string().max(80), why: z.string().max(200).catch("") }))
    .max(6)
    .catch([]),
  food: z
    .array(z.object({ name: z.string().max(80), why: z.string().max(200).catch("") }))
    .max(5)
    .catch([]),
  tips: z.array(z.string().max(200)).max(4).catch([]),
  alongTheWay: z
    .array(z.object({ name: z.string().max(80), why: z.string().max(200).catch("") }))
    .max(4)
    .optional()
    .catch(undefined),
});
export type Suggestion = z.infer<typeof SuggestionSchema>;

/** Personal spending insights. Words only: every number shown in the app comes from code. */
export const InsightsSchema = z.object({
  summary: z.string().max(400).catch(""),
  spending: z.array(z.string().max(220)).max(4).catch([]),
  lastTrip: z.string().max(300).catch(""),
  nextTrips: z
    .array(z.object({ place: z.string().max(60), why: z.string().max(200).catch("") }))
    .max(3)
    .catch([]),
});
export type InsightsAI = z.infer<typeof InsightsSchema>;

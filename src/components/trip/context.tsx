"use client";

import { createContext, useContext, useMemo } from "react";
import type { Member, Trip } from "@/lib/domain";
import type { Actor } from "@/lib/db/ops";
import { toExpenseInput, toMemberInfo, toSettlementInput, type TripData } from "@/lib/db/useTrip";
import { countsTowardBalance } from "@/lib/payments";
import { computeBalances, type ExpenseInput, type MemberBalance, type MemberInfo, type SettlementInput } from "@/lib/money";

export interface TripCtx extends Omit<TripData, "trip"> {
  /** Always loaded: the page renders the provider only once the trip document exists. */
  trip: Trip;
  me: Member | null;
  isAdmin: boolean;
  actor: Actor;
  memberById: Map<string, Member>;
  infos: MemberInfo[];
  inputs: ExpenseInput[];
  settleInputs: SettlementInput[];
  balances: Map<string, MemberBalance>;
  /** Money engine failed on some data (shouldn't happen; surfaced instead of crashing). */
  calcError: string | null;
  currency: string;
  closed: boolean;
}

const Ctx = createContext<TripCtx | null>(null);

export function TripProvider({ data, trip, uid, name, children }: { data: TripData; trip: Trip; uid: string; name: string; children: React.ReactNode }) {
  const value = useMemo<TripCtx>(() => {
    const me = data.members.find((m) => m.uid === uid) ?? null;
    const isAdmin = trip.adminUids.includes(uid);
    const infos = data.members.map(toMemberInfo);
    const inputs = data.expenses.map(toExpenseInput);
    // Only payments the receiver has confirmed move balances (see lib/payments.ts).
    const settleInputs = data.settlements.filter(countsTowardBalance).map(toSettlementInput);
    let balances = new Map<string, MemberBalance>();
    let calcError: string | null = null;
    try {
      balances = computeBalances(infos, inputs, settleInputs);
    } catch (e) {
      calcError = e instanceof Error ? e.message : String(e);
    }
    return {
      ...data,
      trip,
      me,
      isAdmin,
      actor: { uid, name: me?.name ?? name ?? "Someone" },
      memberById: new Map(data.members.map((m) => [m.id, m])),
      infos,
      inputs,
      settleInputs,
      balances,
      calcError,
      currency: trip.baseCurrency,
      closed: trip.status === "closed",
    };
  }, [data, trip, uid, name]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTripCtx() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useTripCtx outside TripProvider");
  return c;
}

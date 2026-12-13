import { describe, expect, it, vi } from "vitest";
import { createBudget } from "../src/core/budget.js";

describe("createBudget", () => {
  it("hands out units up to the limit", () => {
    const budget = createBudget(2);

    expect(budget.claim("a")).toBe(true);
    expect(budget.claim("b")).toBe(true);
    expect(budget.claim("c")).toBe(false);
    expect(budget.claim("a")).toBe(true);
    expect(budget.size).toBe(2);
  });

  it("takes a unit back from a spot that's far off the screen", () => {
    const budget = createBudget(1);
    const evict = vi.fn();

    budget.claim("a", evict);
    budget.setNear("a", false);

    expect(budget.claim("b")).toBe(true);
    expect(evict).toHaveBeenCalledOnce();
  });

  it("never takes a unit from a spot near the screen", () => {
    const budget = createBudget(1);
    const evict = vi.fn();

    budget.claim("a", evict);

    expect(budget.claim("b")).toBe(false);
    expect(evict).not.toHaveBeenCalled();
  });

  it("asks a waiting spot to try again when a unit frees up", () => {
    const budget = createBudget(1);
    const retry = vi.fn();

    budget.claim("a");
    budget.claim("b", undefined, retry);
    budget.release("a");

    expect(retry).toHaveBeenCalledOnce();
  });
});

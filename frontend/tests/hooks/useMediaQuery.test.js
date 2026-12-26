import { expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useMediaQuery } from "../../src/hooks/useMediaQuery.js";
import { mockMatchMedia } from "../helpers/mockMatchMedia.js";

const PHONE = "(max-width: 600px)";
const WIDE = "(min-width: 1200px)";

test("follows the screen when it changes", () => {
  const media = mockMatchMedia();
  const { result } = renderHook(() => useMediaQuery(PHONE));
  expect(result.current).toBe(false);

  act(() => media.setMatches(PHONE, true));
  expect(result.current).toBe(true);

  act(() => media.setMatches(PHONE, false));
  expect(result.current).toBe(false);
});

test("knows the right answer from the start", () => {
  mockMatchMedia().setMatches(PHONE, true);

  const { result } = renderHook(() => useMediaQuery(PHONE));

  expect(result.current).toBe(true);
});

test("listens only to the current query and stops after unmounting", () => {
  const media = mockMatchMedia();
  const { rerender, unmount } = renderHook(({ query }) => useMediaQuery(query), {
    initialProps: { query: PHONE },
  });
  expect(media.countListeners(PHONE)).toBe(1);

  rerender({ query: WIDE });
  expect(media.countListeners(PHONE)).toBe(0);
  expect(media.countListeners(WIDE)).toBe(1);

  unmount();
  expect(media.countListeners(WIDE)).toBe(0);
});

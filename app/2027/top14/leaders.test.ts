import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { fetchLeaders } from "../../../extension/shared/api";

const realFetch = globalThis.fetch;

// Like the real game: the ranking follows the token, selecting a group returns
// a new one, and a selection is not always saved
const makeGame = ({ failRankingOf = 0, unsavedRestores = 0 } = {}) => {
  const game = { saved: 2 };
  let unsaved = unsavedRestores;
  const groupes = [1, 2, 3].map((id) => ({ id, idjg: 7, libelle: `g${id}` }));
  globalThis.fetch = (async (url: string, init: any) => {
    const [path, id] = url.split("/private/")[1]!.split("?")[0]!.split("/");
    const tokenGroup = Number(init.headers.Authorization.split("group-")[1] ?? 2);
    if (path === "usergroup") {
      if (Number(id) === 2 && unsaved > 0) unsaved--;
      else game.saved = Number(id);
      return Response.json({ user: { idg: Number(id), token: `group-${id}` } });
    }
    if (path === "user") {
      return Response.json({ user: { idg: game.saved, groupes } });
    }
    if (tokenGroup === failRankingOf) return new Response("", { status: 500 });
    return Response.json({
      joueurs: Array.from({ length: 12 }, (_, i) => ({
        idjg: tokenGroup * 100 + i + 1,
      })),
    });
  }) as typeof fetch;
  return game;
};

describe("fetchLeaders", () => {
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it("ranks the top 10 of the first and last groups", async () => {
    makeGame();
    const leaders = await fetchLeaders("token");
    assert.deepEqual(
      leaders.map((l) => l.idjg),
      [
        ...Array.from({ length: 10 }, (_, i) => 101 + i),
        ...Array.from({ length: 10 }, (_, i) => 301 + i),
      ],
    );
    assert.deepEqual(
      leaders.slice(0, 3).map((l) => [l.groupId, l.rank]),
      [[1, 1], [1, 2], [1, 3]],
    );
  });

  it("skips your own team and keeps the rank the game gives", async () => {
    makeGame();
    const leaders = await fetchLeaders("token", 103);
    const first = leaders.filter((l) => l.groupId === 1);
    assert.equal(first.length, 10);
    assert.equal(first.some((l) => l.idjg === 103), false);
    assert.deepEqual(
      first.slice(0, 4).map((l) => l.rank),
      [1, 2, 4, 5],
    );
  });

  it("selects the original group again", async () => {
    const game = makeGame();
    await fetchLeaders("token");
    assert.equal(game.saved, 2);
  });

  it("selects the original group again when a ranking fails", async () => {
    const game = makeGame({ failRankingOf: 3 });
    await assert.rejects(fetchLeaders("token"));
    assert.equal(game.saved, 2);
  });

  it("selects again when the game did not save the selection", async () => {
    const game = makeGame({ unsavedRestores: 1 });
    await fetchLeaders("token");
    assert.equal(game.saved, 2);
  });

  it("says which group to pick when it cannot be restored", async () => {
    makeGame({ unsavedRestores: 3 });
    await assert.rejects(fetchLeaders("token"), /pick "g2"/);
  });
});

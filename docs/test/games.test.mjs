import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const games = JSON.parse(readFileSync(new URL("../data/games.json", import.meta.url), "utf8"));

const isHttps = (value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

test("games.json is a non-empty list", () => {
  assert.ok(Array.isArray(games) && games.length > 0);
});

test("ids are unique, lowercase slugs", () => {
  const ids = games.map((game) => game.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

for (const game of games) {
  test(`entry "${game.id}" is well formed`, () => {
    assert.ok(["game", "tool"].includes(game.kind), "kind must be game or tool");
    for (const field of ["name", "description", "author", "platform"]) {
      assert.equal(typeof game[field], "string", `${field} must be a string`);
      assert.ok(game[field].trim().length > 0, `${field} must not be empty`);
    }
    assert.ok(game.description.length <= 200, "description is over 200 characters");
    assert.ok(isHttps(game.url), "url must be https");
    assert.ok(isHttps(game.authorUrl), "authorUrl must be https");
    assert.ok(Array.isArray(game.tags) && game.tags.length <= 4, "up to four tags");
    assert.match(game.added, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(!Number.isNaN(Date.parse(game.added)), "added must be a real date");
  });
}

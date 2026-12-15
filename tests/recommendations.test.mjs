import test from "node:test";
import assert from "node:assert/strict";
import {
  filterAndRankRecommendations,
  recommendationGenres,
} from "../src/lib/recommendations.ts";

function anime(id, genres, score = 80) {
  return { id, title: `Anime ${id}`, genres, score };
}

test("recommendation genres skip hentai and keep distinct discovery genres", () => {
  assert.deepEqual(
    recommendationGenres(["Comedy", "Hentai", "comedy", "Romance"]),
    ["Comedy", "Romance"],
  );
});

test("recommendations only include candidates that actually match selected genres", () => {
  const comedy = anime(1, ["Comedy", "Drama"]);
  const romcom = anime(2, ["Comedy", "Romance"]);
  const action = anime(3, ["Action", "Adventure"], 100);
  const watched = anime(4, ["Comedy"]);

  const results = filterAndRankRecommendations(
    [[comedy, action, watched], [romcom, comedy]],
    ["Comedy", "Romance"],
    [4],
  );

  assert.deepEqual(results.map((item) => item.id), [2, 1]);
});

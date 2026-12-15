import test from "node:test";
import assert from "node:assert/strict";
import {
  filterAndRankRecommendations,
  recommendationGenres,
} from "../src/lib/recommendations.ts";

function anime(id, genres, score = 80) {
  return { id, title: `Anime ${id}`, genres, score };
}

test("recommendation genres include hentai and deduplicate categories", () => {
  assert.deepEqual(
    recommendationGenres(["Comedy", "Hentai", "comedy", "Romance"]),
    ["Comedy", "Hentai"],
  );
});

test("recommendations require every selected genre, not a single loose match", () => {
  const comedyOnly = anime(1, ["Comedy", "Drama"]);
  const naruto = anime(2, ["Action", "Adventure", "Comedy"], 100);
  const comedyHentai = anime(3, ["Comedy", "Hentai"]);
  const watched = anime(4, ["Comedy", "Hentai"]);

  const results = filterAndRankRecommendations(
    [[comedyOnly, naruto, watched], [comedyHentai, comedyOnly]],
    ["Comedy", "Hentai"],
    [4],
  );

  assert.deepEqual(results.map((item) => item.id), [3]);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  filterAndRankRecommendations,
  recommendationGenres,
} from "../src/lib/recommendations.ts";

function anime(id, genres, score = 80) {
  return { id, title: `Anime ${id}`, genres, score };
}

test("recommendation genres omit Hentai and deduplicate remaining categories", () => {
  assert.deepEqual(
    recommendationGenres(["Comedy", "Hentai", "comedy", "Romance"]),
    ["Comedy", "Romance"],
  );
  assert.deepEqual(recommendationGenres(["Hentai"]), []);
});

test("recommendations omit adult Hentai titles and require every remaining selected genre", () => {
  const comedyOnly = anime(1, ["Comedy", "Drama"]);
  const naruto = anime(2, ["Action", "Adventure", "Comedy"], 100);
  const comedyHentai = anime(3, ["Comedy", "Hentai"]);
  const watched = anime(4, ["Comedy", "Hentai"]);
  const adultFlagged = { ...anime(5, ["Comedy"]), isAdult: true };

  const results = filterAndRankRecommendations(
    [[comedyOnly, naruto, watched, adultFlagged], [comedyHentai, comedyOnly]],
    ["Comedy", "Hentai"],
    [4],
  );

  assert.deepEqual(results.map((item) => item.id), [2, 1]);
});

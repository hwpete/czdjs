interface BootstrapMarker {
  readonly entry: "game.js";
  readonly stage: "e02-build-only";
}

const bootstrapMarker: BootstrapMarker = Object.freeze({
  entry: "game.js",
  stage: "e02-build-only",
});

void bootstrapMarker;

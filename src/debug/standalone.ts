import { drawDebug } from "./overlay.js";

(window as { __autoAdsDebug?: typeof drawDebug }).__autoAdsDebug = drawDebug;

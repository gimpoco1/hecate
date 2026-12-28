import { formatDistance } from "./distanceFormat";
import { splitRoute } from "./geo";
import { t } from "./i18n";
import type { JourneyRecapRoute } from "./journeyRecap";
import type { Coordinate } from "./types";

/** Export only the route silhouette and totals, excluding coordinates, street names and timestamps. */
export async function createJourneyShareImage(route: JourneyRecapRoute, newGroundKm: number, travelledKm: number, duration: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw new Error(t("Could not create the journey image. Try again."));
  const font = getComputedStyle(document.body).fontFamily;
  await document.fonts.load(`700 64px ${font}`);
  const { north, south, east, west } = route.bounds;
  const longitudeScale = Math.cos((north + south) * Math.PI / 360);
  const scale = 820 / Math.max((east - west) * longitudeScale, north - south, Number.EPSILON);
  context.fillStyle = "#183c2f";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.lineJoin = "round";
  context.lineCap = "round";
  context.lineWidth = 2;
  context.strokeStyle = "#2a4b3b";
  for (let radius = 72; radius < 700; radius += 56) {
    context.beginPath();
    context.arc(540, 540, radius, 0, 2 * Math.PI);
    context.stroke();
  }
  const trace = (segments: Coordinate[][], color: string): void => {
    context.strokeStyle = color;
    context.lineWidth = 15;
    context.beginPath();
    for (const segment of segments) {
      segment.forEach(({ lng, lat }, index) => {
        const x = 540 + (lng - (west + east) / 2) * longitudeScale * scale;
        const y = 540 - (lat - (north + south) / 2) * scale;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
    }
    context.stroke();
  };
  trace(splitRoute(route.points), "#eeeade");
  trace(route.newGroundSegments, "#d9f26a");
  context.fillStyle = "#f7f4ed";
  context.fillRect(0, 1080, 1080, 270);
  context.font = `700 44px ${font}`;
  context.fillText("Hecate", 64, 84);
  const metrics = [
    [formatDistance(newGroundKm), t("New ground")],
    [formatDistance(travelledKm), t("Travelled")],
    [duration, t("Duration")],
  ];
  context.textAlign = "center";
  metrics.forEach(([value, label], index) => {
    const center = 180 + index * 360;
    context.fillStyle = "#183c2f";
    context.font = `700 64px ${font}`;
    context.fillText(value, center, 1218, 320);
    context.font = `500 32px ${font}`;
    context.fillText(label, center, 1276, 320);
  });
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error(t("Could not create the journey image. Try again.")));
  }, "image/png"));
}

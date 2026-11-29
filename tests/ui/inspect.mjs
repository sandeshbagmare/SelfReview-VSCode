import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

/** Decodes the real recording and retains full-timeline storyboards for manual review. */
export async function inspectRecording(videoFile, directory) {
  const browser = await chromium.launch({
    headless: true,
    chromiumSandbox: true,
  });
  try {
    const page = await browser.newPage();
    const bytes = await fs.readFile(videoFile);
    await page.setContent(
      `<video muted preload="auto" src="data:video/webm;base64,${bytes.toString("base64")}"></video>`,
    );
    const result = await page.evaluate(async () => {
      const video = document.querySelector("video");
      await new Promise((resolve, reject) => {
        if (video.readyState >= 2) resolve();
        else {
          video.onloadeddata = resolve;
          video.onerror = () => reject(Error("Recording could not be decoded"));
        }
      });
      if (!Number.isFinite(video.duration) || video.duration <= 0)
        throw Error("Recording has no finite duration");
      const result = {
        durationSeconds: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        sheets: [],
      };
      const times = [];
      for (let time = 0; time < video.duration; time += 2) times.push(time);
      for (let start = 0; start < times.length; start += 20) {
        const chunk = times.slice(start, start + 20),
          canvas = document.createElement("canvas");
        canvas.width = 1280;
        canvas.height = Math.ceil(chunk.length / 4) * 220;
        const context = canvas.getContext("2d");
        context.fillStyle = "#111";
        context.fillRect(0, 0, canvas.width, canvas.height);
        for (let index = 0; index < chunk.length; index += 1) {
          await new Promise((resolve, reject) => {
            const timeout = setTimeout(
              () => reject(Error("Recording seek timed out")),
              10000,
            );
            video.addEventListener(
              "seeked",
              () => {
                clearTimeout(timeout);
                resolve();
              },
              { once: true },
            );
            video.currentTime = Math.max(
              0.01,
              Math.min(chunk[index], video.duration - 0.05),
            );
          });
          const x = (index % 4) * 320,
            y = Math.floor(index / 4) * 220;
          context.drawImage(video, x, y, 320, 200);
          context.fillStyle = "white";
          context.font = "15px sans-serif";
          context.fillText(`${chunk[index].toFixed(1)} s`, x + 8, y + 216);
        }
        result.sheets.push({
          startSeconds: chunk[0],
          endSeconds: chunk.at(-1),
          png: canvas.toDataURL("image/png").split(",")[1],
        });
      }
      video.currentTime = 0;
      video.playbackRate = 8;
      await video.play();
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(Error("Full recording playback timed out")),
          Math.max(30000, (video.duration / 8) * 2000),
        );
        video.onended = () => {
          clearTimeout(timeout);
          resolve();
        };
        video.onerror = () => {
          clearTimeout(timeout);
          reject(Error("Full recording playback failed"));
        };
      });
      result.fullPlaybackEnded = video.ended;
      result.decodedFrames = video.getVideoPlaybackQuality().totalVideoFrames;
      return result;
    });
    assert(result.fullPlaybackEnded && result.decodedFrames > 0);
    for (const [index, sheet] of result.sheets.entries()) {
      sheet.path = `video-storyboard-${String(index + 1).padStart(2, "0")}.png`;
      await fs.writeFile(
        path.join(directory, sheet.path),
        Buffer.from(sheet.png, "base64"),
      );
      delete sheet.png;
    }
    result.manualReviewRequired = true;
    await fs.writeFile(
      path.join(directory, "video-inspection.json"),
      JSON.stringify(result, null, 2) + "\n",
    );
    return result;
  } finally {
    await browser.close();
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const directory = path.resolve(process.argv[2] || ".");
  const result = JSON.parse(
    await fs.readFile(path.join(directory, "result.json"), "utf8"),
  );
  assert(result.videoFile, "Result does not identify a recording");
  console.log(
    JSON.stringify(
      await inspectRecording(path.join(directory, result.videoFile), directory),
    ),
  );
}

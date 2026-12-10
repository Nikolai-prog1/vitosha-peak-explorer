import React, { useState } from "react";
import htm from "htm";

const html = htm.bind(React.createElement);
const LICENSE_PATHS = {
  "CC BY 2.5": "by/2.5",
  "CC BY-SA 3.0": "by-sa/3.0",
  "CC BY-SA 4.0": "by-sa/4.0",
};

const PHOTOS = {
  "peak-26862677": {
    file: "Cherni_Vrah_Vitosha_07.jpg",
    author: "Иван",
    license: "CC BY-SA 4.0",
    height: 720,
    alt: ["Метеорологичната станция и тревистото било на Черни връх", "The weather station and grassy ridge of Cherni vrah"],
  },
  "peak-499996634": {
    file: "Golyam-Rezen.JPG",
    author: "Nikolay Rainov",
    license: "CC BY 2.5",
    height: 720,
    alt: ["Заснеженият Голям Резен с радарната станция, погледнат от Черни връх", "Snow-covered Golyam Rezen and its radar station, seen from Cherni vrah"],
  },
  "peak-274078176": {
    file: "Малък_резен.jpg",
    author: "Detelin42",
    license: "CC BY-SA 4.0",
    height: 720,
    alt: ["Скалите на Малък Резен над тревистия склон", "The rocks of Malak Resen above the grassy slope"],
  },
  "peak-274078085": {
    file: "Skoparnik_IMG_8330.jpg",
    author: "Deyan Vasilev (Dido3)",
    license: "CC BY-SA 3.0",
    height: 640,
    alt: ["Билото на Скопарника с петна от сняг", "The ridge of Skoparnika with patches of snow"],
  },
  "peak-3001939533": {
    file: "Витоша_Камен_дел.JPG",
    author: "Tanasy",
    license: "CC BY-SA 4.0",
    height: 720,
    alt: ["Скалите на връх Камен дел с изглед към София", "The rocks on Kamen del with a view over Sofia"],
  },
};

export function SummitPhoto({ peakId, language, assetBase }) {
  const [unavailable, setUnavailable] = useState(false);
  const photo = PHOTOS[peakId];
  if (!photo || unavailable) return null;

  const source = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(photo.file)}`;
  const license = `https://creativecommons.org/licenses/${LICENSE_PATHS[photo.license]}/`;
  const english = language === "en";
  return html`<figure className="v2-summit-photo">
    <img src=${`${assetBase}/summits/${peakId}.webp`} width="960" height=${photo.height} alt=${photo.alt[english ? 1 : 0]} loading="lazy" decoding="async" onError=${() => setUnavailable(true)}/>
    <figcaption>
      <a href=${source} target="_blank" rel="noopener noreferrer">${photo.author}</a>
      <span aria-hidden="true">·</span>
      <a href=${license} target="_blank" rel="noopener noreferrer">${photo.license}</a>
      <span aria-hidden="true">·</span>
      <span>${english ? "Resized" : "Преоразмерена"}</span>
    </figcaption>
  </figure>`;
}

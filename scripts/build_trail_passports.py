"""Build public/data/trail-passports.json from the trail passports and their GPX tracks.

The two passports (PDF, Vitosha Nature Park) were prepared by Veradina Nacheva and
handed over through the Bulgarian Avalanche Association. Their tables are curated
below by hand from the PDF text; the GPX files are the "Свали GPX трак" links of
each passport. Raw GPX files stay outside the repository because they hold the
recorder's timestamps and device data; only a simplified line without times is
published.

GPX 1.1 coordinates are WGS84 longitude/latitude (EPSG:4326) by specification. The
passport coordinates are WGS84 degrees and decimal minutes. The script checks both
by measuring each passport point's distance to the track and flags points that do
not lie on the route instead of drawing them in a wrong place.

Usage:
  python scripts/build_trail_passports.py --gpx-dir "C:/Users/<you>/Desktop/vitosha/gpx"
"""
from __future__ import annotations

import argparse
import json
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data" / "trail-passports.json"
GPX_NS = {"g": "http://www.topografix.com/GPX/1/1"}
SIMPLIFY_TOLERANCE_M = 3.0
ON_TRACK_M = 120.0  # Phone/GPS points within this distance are treated as on the route.

# Category keys translate in the UI (src/i18n.js, passportKind*).
KINDS = {
    "start", "finish", "restaurant", "hut", "fountain", "rest_area", "junction", "bridge", "viewpoint",
    "landmark", "sport_area", "marking", "signage", "waste", "drainage", "fallen_tree", "overgrown",
    "trail_damage", "wetland", "bench", "boardwalk",
}

SEVERITY_LEVELS = [  # Longest prefix first.
    ("средна – висока", "medium-high"), ("средна - висока", "medium-high"),
    ("ниска – средна", "low-medium"), ("ниска - средна", "low-medium"),
    ("средна", "medium"), ("ниска", "low"), ("висока", "high"),
]

DDM = re.compile(r"(\d+)°\s*(\d+(?:\.\d+)?)\s*['‘’]?\s*([NS]),\s*(\d+)°\s*(\d+(?:\.\d+)?)\s*['‘’]?\s*([EW])")


def ddm(text: str) -> list[float]:
    match = DDM.fullmatch(text.strip())
    if not match:
        raise ValueError(f"Not a degrees-decimal-minutes pair: {text!r}")
    lat_d, lat_m, ns, lon_d, lon_m, ew = match.groups()
    lat = (int(lat_d) + float(lat_m) / 60) * (1 if ns == "N" else -1)
    lon = (int(lon_d) + float(lon_m) / 60) * (1 if ew == "E" else -1)
    return [round(lon, 6), round(lat, 6)]


# --------------------------------------------------------------------------- sources
# Point tuples: (kind, title_bg, elevation_m or None, [coordinate strings], description_bg)
# Issue tuples: (kind, title_bg, [coordinate strings], severity_bg or None, description_bg, pdf page)

BISTRITSA = {
    "id": "bistritsa-aleko",
    "name_bg": "с. Бистрица → Бистришко бранище → х. Алеко",
    "name_en": "Bistritsa → Bistrishko Branishte → Aleko hut",
    "short_bg": "Бистрица – Алеко", "short_en": "Bistritsa – Aleko",
    "pdf": "Vitosha-trail-passport-Bistritsa-B.branishte-Aleko.pdf",
    "gpx": "bistritsa-aleko.gpx",
    "gpx_source_name": "Бистрица-Бистр.бранище-Алеко_VN.gpx",
    "gpx_link": "https://drive.google.com/file/d/1D6rXaMFpiE6SZhP9vLBYoxlvZe9dSemK/view",
    "color": "#e0457b",
    "route_type": "linear",
    "facts": {
        "length_km": 9.2, "ascent_m": 908, "descent_m": 0, "duration_h": 3,
        "elevation_min_m": 900, "elevation_max_m": 1808,
        "difficulty": "T1", "difficulty_bg": "лесна", "difficulty_en": "easy",
        "season_bg": "Целогодишно", "season_en": "All year",
    },
    "source_notes": ["Спускането е записано в паспорта като „000 м“ (еднопосочен маршрут нагоре)."],
    "description_bg": "Пътека с постепенно изкачване, почти изцяло в горски пояс. Пътеката преминава през резерват „Бистришко бранище“. Маршрутът приключва при х. „Алеко“ – стопанисвана, предлагаща нощувки, храна и напитки. База на ПСС. Множество ски-писти.",
    "description_en": "A gradual climb almost entirely through forest, crossing the Bistrishko Branishte reserve and ending at the staffed Aleko hut (beds, food, mountain rescue base, ski slopes).",
    "notice_bg": "Движението през резервата е разрешено само по официалната маркирана туристическа пътека от с. Бистрица за х. Алеко!",
    "notice_en": "Inside the reserve, walking is allowed only on the official marked trail from Bistritsa to Aleko hut.",
    "marking_bg": ["Лятна лентова маркировка, зелен цвят"],
    "marking_en": ["Summer stripe marking, green"],
    "marking_swatch": "#00b050",
    "amenities": {"fountain": True, "rest_area": True, "hut": True, "shelter": False},
    "trailheads": [
        {"role": "start", "name_bg": "Спирка на автобус №69, 70, 98, 314 в с. Бистрица", "name_en": "Bus stop for lines 69, 70, 98, 314 in Bistritsa", "maps_url": "https://maps.app.goo.gl/bcNad4uh6TeEeXeX7"},
        {"role": "finish", "name_bg": "Последна спирка на автобус 66 и паркинг до нея, при кабинковия лифт", "name_en": "Last stop of bus 66 and the car park by the gondola lift", "maps_url": "https://maps.app.goo.gl/uv5BAWbrXtr1kRCh6"},
    ],
    "status_updated": "2026-08-23",
    "recommendations_bg": [
        "Поставяне на маркировка/указателни табели/инф. табло още от центъра на с. Бистрица и на разклоните в с. Бистрица за пътеките към планината.",
        "Подновяване на счупените информационни табла, колове и туристическа маркировка.",
        "Почистване на отпадъците.",
        "Подновяване/поставяне на нови дървени пейки, възстановяване и поддържане на занемарения кът за отдих.",
        "Възстановяване на компрометираните участъци от пътеката.",
        "Цялостен ремонт на счупените мостове.",
        "Прочистване на падналите дървета по и над пътеката, доколкото е възможно, където те са извън границите на резервата.",
        "Прочистване на обраслите с растителност участъци, където те са извън границите на резервата.",
        "Прочистване на отводнителни канавки; оформяне на повредените краища на отводнителна канавка.",
        "Поставяне на дървена скара/мост, където са повредени или липсват.",
        "Прочистване на затлачените и ремонт на повредените отводнителни канавки.",
    ],
    "points": [
        ("start", "с. Бистрица (начало)", 900, ["42°35.1480'N, 23°21.5670'E"], "Начало на маршрута – центъра на с. Бистрица; автобусна спирка."),
        ("junction", "Разклонения", 943, ["42°35.0260'N, 23°21.1680'E"], "Няколко разклонения в селото, при които липсват указателни табели/маркировка за маршрути към ПП „Витоша“."),
        ("junction", "Разклонения", 1070, ["42°34.4520'N, 23°20.6380'E"], "Няколко разклонения в селото, при които липсват указателни табели/маркировка за маршрути към ПП „Витоша“."),
        ("fountain", "Чешма, зона за отдих", 1080, ["42°34.4470'N, 23°20.5800'E"], "Работеща питейна чешма с кът за отдих, обособен от няколко големи камъка. Липсват дървени пейки."),
        ("fountain", "Чешма", 1085, ["42°36.2950'N, 23°14.4840'E"], "Чешма, разхвърляни отпадъци."),
        ("junction", "Разклон", 1112, ["42°34.4200'N, 23°20.3600'E"], "Разклон с туристическа пътека за Нископланинската обиколна пътека (синя маркировка). Паднало инф. табло."),
        ("bridge", "Мост", 1227, ["42°34.2230'N, 23°19.6730'E"], "Компрометиран дървен мост."),
        ("rest_area", "Зона за отдих", 1320, ["42°34.0810'N, 23°19.3120'E"], "Занемарен кът за отдих."),
        ("bridge", "Мост (липсващ)", 1384, ["42°36.2950'N, 23°14.4840'E"], "Липсващ и компрометиран мост през реката."),
        ("bridge", "Мост (липсващ)", 1449, ["42°33.9030'N, 23°18.8800'E"], "Липсващ и компрометиран мост през реката."),
        ("rest_area", "Зона за отдих", 1751, ["42°34.4990'N, 23°18.1680'E"], "Компрометирана пейка."),
        ("landmark", "Забележителност, мост", 1757, ["42°34.5110'N, 23°18.1570'E"], "Забележителност – каменната река. Компрометиран дървен мост, преминаващ през нея."),
        ("finish", "х. Алеко (финал)", 1805, ["42°34.9410'N, 23°17.5360'E"], "Стопанисвана хижа, предлагаща нощувки, храна и напитки. База на ПСС. Множество ски-писти."),
    ],
    "issues": [
        ("marking", "Първоначална туристическа маркировка", ["42°35.0970'N, 23°21.2790'E"], "Ниска. Трудно забележима маркировка, далеч от центъра.", "Първата туристическа маркировка се намира едва на 30 м от центъра на с. Бистрица. Препоръчително е обособяване на маркировки/указателни табели/инф. табло по-близо до центъра на с. Бистрица.", 2),
        ("signage", "Разклон. Липсващи указателни табели", ["42°35.0260'N, 23°21.1680'E", "42°34.4520'N, 23°20.6380'E"], "Ниска. Затруднена ориентация в населеното място.", "Няколко разклонения в селото, при които липсват указателни табели/маркировка за маршрути към ПП „Витоша“.", 2),
        ("waste", "Замърсяване с метални отпадъци", ["42°34.4470'N, 23°20.5800'E"], "Ниска. Естетически характер.", "Изхвърлени стари метални отпадъци.", 3),
        ("fountain", "Чешма, кът за отдих", ["42°34.4470'N, 23°20.5800'E"], None, "Работеща питейна чешма с кът за отдих, обособен от няколко големи камъка. Липсват дървени пейки.", 3),
        ("waste", "Чешма, разхвърляни отпадъци", ["42°36.2950'N, 23°14.4840'E"], "Ниска. Естетически характер.", "Изхвърлени отпадъци около питейна чешма.", 3),
        ("signage", "Компрометирани указателни табели", ["42°36.2950'N, 23°14.4840'E"], "Ниска. Естетически характер.", "Указателни табели в лошо състояние – липса на информативни надписи, надраскани с графити и облепени с лепенки.", 4),
        ("signage", "Разклон. Паднало инф. табло", ["42°34.4200'N, 23°20.3600'E"], "Ниска. Естетически характер.", "Разклон с туристическа пътека за Нископланинската обиколна пътека (синя маркировка). Указателните табели са в лошо състояние – облепени с лепенки, ръжда и замърсена повърхност. Паднало неподдържано инф. табло.", 4),
        ("drainage", "Затлачени отводнителни канавки №1", ["42°34.2460'N, 23°19.8810'E"], "Ниска – нарушава функцията на отводнителните канавки. Създава условия за изравяне на пътеките от преливащи дъждовни води. Вероятност от спъване, ходете внимателно.", "Затлачени отводнителни канавки, разместени фрагменти от канавките.", 4),
        ("bridge", "Компрометиран дървен мост №1", ["42°34.2230'N, 23°19.6730'E"], "Ниска – средна. Преминавайте внимателно. Естетически и функционален характер.", "Повредени и нестабилни дъски на дървен мост над р. Бистрица.", 5),
        ("signage", "Повреден кол на указателен стълб", ["42°34.1940'N, 23°19.6560'E"], "Ниска – средна. Потенциална възможност да падне и нарани хора по пътеката.", "Повреден и наклонен кол на указателен стълб. Липсващи указателни табели.", 5),
        ("drainage", "Затлачени отводнителни канавки №2", ["42°34.1260'N, 23°19.4350'E", "42°34.1240'N, 23°19.4350'E", "42°34.0940'N, 23°19.3640'E", "42°34.0960'N, 23°19.3540'E", "42°34.0830'N, 23°19.3270'E"], "Ниска – нарушава функцията на отводнителните канавки. Създава условия за изравяне на пътеките от преливащи дъждовни води. Вероятност от спъване, ходете внимателно.", "Затлачени отводнителни канавки, разместени фрагменти от канавките. Необходимо е прочистване.", 5),
        ("trail_damage", "Компрометирани стъпала, пътека. Занемарен кът за отдих", ["42°34.0810'N, 23°19.3120'E"], "Ниска. Естетически и функционален характер.", "Разместени фрагменти от каменни стъпала и пътека. Остатъци от разграждащи се дървета. Указателни табели, облепени със стикери.", 6),
        ("fallen_tree", "Счупени и разпилени дървета по пътеката №1", ["42°34.0580'N, 23°19.2360'E", "42°34.0540'N, 23°19.2100'E"], "Ниска – средна. Заобикаляйте стърчащите клони/дънер.", "Счупени и разпилени дървета по пътеката със стърчащи остри клони и дънер.", 6),
        ("fallen_tree", "Паднало дърво над пътеката №2", ["42°34.0430'N, 23°19.1980'E"], "Средна. Преминавайте внимателно – нужно е навеждане отдолу.", "Паднало дърво през пътеката – затруднява преминаването.", 6),
        ("overgrown", "Обрасла пътека", ["42°34.0420'N, 23°19.1970'E"], "Ниска. Вероятност от заемане и закриване на пътеката от растителност.", "Обрасла пътека с растителност.", 7),
        ("fallen_tree", "Дърво на пътеката №3. Компрометирано инф. табло", ["42°36.2950'N, 23°14.4840'E"], "Ниска. Естетически и функционален характер.", "Паднало дърво близо до пътеката. Компрометирано информационно табло за резерват „Бистришко бранище“.", 7),
        ("fallen_tree", "Дървета на, до пътеката №4", ["42°36.2950'N, 23°14.4840'E"], "Ниска.", "Паднало дърво/дъски близо до пътеката.", 7),
        ("bridge", "Липса на мост през реката №1", ["42°36.2950'N, 23°14.4840'E"], "Ниска – средна. Вероятност от спъване/стъпване в реката.", "Нестабилни летви и камъни, приспособени като мост през реката.", 8),
        ("drainage", "Затлачени отводнителни канавки №3", ["42°36.2950'N, 23°14.4840'E"], "Ниска – нарушава функцията на отводнителните канавки.", "Затлачени (в ниска степен) отводнителни канавки.", 8),
        ("drainage", "Компрометирана отводнителна канавка №4", ["42°34.0110'N, 23°19.0570'E"], "Ниска – нарушена функция. Създава условия за изравяне на пътеките от преливащи дъждовни води. Вероятност от спъване/стъпване в кал.", "Разместени покрайни (бордюрни или укрепващи) камъни на канавката.", 8),
        ("fallen_tree", "Паднало дърво на пътеката №5", ["42°34.0100'N, 23°19.0530'E"], "Ниска. Заобикаляйте стърчащите клони.", "Паднало дърво със стърчащи счупени клони на пътеката.", 9),
        ("fallen_tree", "Паднали дървета на пътеката №6", ["42°33.9790'N, 23°18.9900'E"], "Средна. Преминавайте внимателно – нужно е навеждане отдолу и прескачане.", "Паднали няколко дървета със стърчащи счупени клони на и над пътеката.", 9),
        ("fallen_tree", "Паднали дървета в реката №7", ["42°33.9060'N, 23°18.8880'E"], "Ниска.", "Паднали няколко дървета в реката. Не пречат на преминаването, но задръстват реката.", 9),
        ("bridge", "Компрометиран мост №2", ["42°33.9030'N, 23°18.8800'E"], "Ниска – средна. Естетически и функционален характер. Преминавайте внимателно, вероятност от пропадане/спъване.", "Липсващи и счупени фрагменти от дървен мост над реката.", 10),
        ("signage", "Паднало инф. табло на резервата", ["42°33.8870'N, 23°18.8790'E"], "Ниска.", "Паднало инф. табло на резерват „Бистришко бранище“.", 10),
        ("fallen_tree", "Паднали дървета на пътеката №8", ["42°33.8730'N, 23°18.8140'E", "42°33.8820'N, 23°18.8500'E"], "Ниска – средна. Преминавайте внимателно, нужно е прескачане и навеждане.", "Паднали дървета на/над пътеката.", 10),
        ("fallen_tree", "Паднали дървета на пътеката №9", ["42°33.8750'N, 23°18.8070'E", "42°33.8760'N, 23°18.8000'E"], "Ниска.", "Паднали дървета встрани от пътеката – не пречат на преминаването. Необходимо е прочистване.", 11),
        ("fallen_tree", "Паднали дървета на пътеката №10", ["42°33.8760'N, 23°18.7840'E", "42°33.9390'N, 23°18.5760'E"], "Ниска.", "Паднали дървета на и до пътеката. Необходимо е прочистване.", 11),
        ("fallen_tree", "Паднали дървета на пътеката №11", ["42°33.9380'N, 23°18.5790'E", "42°33.9440'N, 23°18.5860'E"], "Ниска – средна. Преминавайте внимателно, нужно е прескачане и навеждане.", "Паднали дървета на и над пътеката. Необходимо е прочистване.", 11),
        ("fallen_tree", "Паднали дървета на пътеката №12", ["42°33.9600'N, 23°18.6470'E", "42°33.9750'N, 23°18.6760'E"], "Ниска.", "Паднали дървета на и до пътеката. Обрасла растителност, която закрива пътеката.", 12),
        ("fallen_tree", "Паднали дървета на пътеката №13", ["42°33.9770'N, 23°18.6820'E", "42°33.9780'N, 23°18.6830'E"], "Ниска – средна. Преминавайте внимателно, нужно е прескачане и навеждане.", "Нагъсто паднали дървета, които пречат на преминаването по пътеката.", 12),
        ("fallen_tree", "Паднали дървета на пътеката №14", ["42°33.9780'N, 23°18.6830'E"], "Ниска – средна. Преминавайте внимателно, нужно е прескачане и навеждане.", "Нагъсто паднали дървета, които пречат на преминаването по пътеката.", 12),
        ("fallen_tree", "Паднали дървета на пътеката №15", ["42°33.9940'N, 23°18.7200'E", "42°33.9950'N, 23°18.7210'E"], "Средна. Преминавайте внимателно – нужно е навеждане отдолу и прескачане.", "Множество паднали дървета по пътеката (стърчащи клони), които пречат на преминаването. Обрасла растителност, която закрива пътеката.", 13),
        ("fallen_tree", "Паднали дървета на пътеката №16", ["42°33.9980'N, 23°18.7320'E", "42°34.0150'N, 23°18.7750'E"], "Ниска – средна.", "Множество паднали дървета на и до пътеката, които пречат на преминаването. Обрасла растителност, която закрива пътеката.", 13),
        ("fallen_tree", "Паднали дървета на пътеката №17", ["42°34.0760'N, 23°18.7720'E", "42°34.1270'N, 23°18.7040'E"], "Ниска. Преминавайте внимателно – нужно е прескачане.", "Паднали дървета на и до пътеката, които пречат на преминаването. Обрасла растителност, която закрива пътеката.", 13),
        ("overgrown", "Обрасла пътека", ["42°34.0790'N, 23°18.7710'E"], "Ниска.", "Обрасла растителност, която закрива пътеката.", 14),
        ("boardwalk", "Компрометирана дървена скара №1", ["42°34.3350'N, 23°18.6910'E"], "Ниска. Естетически и функционален характер.", "Изгнили и липсващи компоненти на дървената скара, оформяща пътеката. Необходимо е подновяване.", 14),
        ("trail_damage", "Компрометирана каменна пътека", ["42°34.3420'N, 23°18.6880'E"], "Ниска – средна. Преминавайте внимателно – вероятност от спъване, стъпване в кал.", "Липсващи фрагменти (камъни) от участък от пътеката, оформен от камъни. Необходимо е подновяване.", 14),
        ("trail_damage", "Компрометиран участък от пътеката", ["42°34.3640'N, 23°18.6840'E"], "Ниска. Естетически и функционален характер. Преминавайте внимателно.", "Прогнила дървесина върху пътеката, разместени фрагменти (камъни) от участък от пътеката, оформен от камъни. Необходимо е подновяване.", 15),
        ("drainage", "Затлачена отводнителна канавка №5", ["42°34.3670'N, 23°18.6860'E"], "Ниска – нарушава функцията на отводнителната канавка.", "Затлачена отводнителна канавка. Необходимо е прочистване.", 15),
        ("trail_damage", "Компрометиран участък от пътеката", ["42°34.3710'N, 23°18.6860'E"], "Ниска. Естетически и функционален характер. Преминавайте внимателно.", "Разместени фрагменти на оформен участък от пътеката.", 15),
        ("drainage", "Компрометирана отводнителна канавка №5", ["42°34.4250'N, 23°18.6950'E"], "Ниска – нарушена функция. Създава условия за изравяне на пътеките от преливащи дъждовни води. Вероятност от спъване/стъпване в кал.", "Разместени покрайни (бордюрни или укрепващи) камъни на канавката. Затлачени с пръст и кал.", 16),
        ("boardwalk", "Компрометирана дървена скара №2", ["42°34.4360'N, 23°18.4410'E"], "Ниска. Естетически и функционален характер.", "Изгнили и липсващи компоненти на дървената скара, оформяща пътеката. Необходимо е подновяване.", 16),
        ("bench", "Компрометирана пейка", ["42°34.4990'N, 23°18.1680'E"], "Ниска. Естетически и функционален характер.", "Счупени и разместени елементи на пейката.", 16),
        ("bridge", "Компрометиран дървен мост №3", ["42°34.5050'N, 23°18.1650'E", "42°34.5110'N, 23°18.1570'E"], "Средна – висока. Естетически и функционален характер. Преминавайте внимателно. Възможно е спъване, пропадане на крак.", "Счупени, разместени, изгнили дъски на дървения мост по цялата му дължина. На места има сковани/ремонтирани, но те също представляват опасност от спъване. Нужен е цялостен ремонт.", 17),
        ("trail_damage", "Компрометиран участък от пътеката", ["42°36.2950'N, 23°14.4840'E"], "Ниска – възможно спъване в камъни/стъпване в кал.", "Разместени и липсващи камъни, оформящи пътеката. Необходимо е подновяване.", 17),
    ],
}

KOPITOTO = {
    "id": "boyan-petrov-kopitoto",
    "name_bg": "Кв. Княжево / р-нт „Шишарка“ → Копитото",
    "name_en": "Knyazhevo / Shisharka restaurant → Kopitoto",
    "short_bg": "Пътеката на Боян Петров – Копитото", "short_en": "Boyan Petrov trail – Kopitoto",
    "pdf": "Vitosha-trail-passport-Boyan Petrov-Kopitoto_VN.pdf",
    "gpx": "boyan-petrov-kopitoto.gpx",
    "gpx_source_name": "Княжево_Копито_VN.gpx",
    "gpx_link": "https://drive.google.com/file/d/1bCRzJezPfgEhAY9LCKnnYXJl6Ym6-QY4/view",
    "color": "#f2a100",
    "route_type": "loop",
    "facts": {
        "length_km": 7.07, "ascent_m": 668, "descent_m": 658, "duration_h": 3,
        "elevation_min_m": 691, "elevation_max_m": 1348,
        "difficulty": "T5", "difficulty_bg": "трудна", "difficulty_en": "difficult",
        "season_bg": "Пролет, лято, есен", "season_en": "Spring, summer, autumn",
    },
    "source_notes": [],
    "description_bg": "Кръгов маршрут по емблематичната тренировъчна пътека на алпиниста Боян Петров до местност Копитото (горна станция на стария лифт и телевизионната кула) и слизане през местността „Малкото Копито“, напълно в горския пояс.",
    "description_en": "A loop on the mountaineer Boyan Petrov's signature training path up to Kopitoto (old lift top station and TV tower), descending through Malkoto Kopito, entirely in the forest belt.",
    "notice_bg": "Подходяща е за добре подготвени туристи. Изкачването следва билото право нагоре, под трасето на бившия Княжевски лифт. Преобладаващо техничен терен: стръмно изкачване, което в преходните сезони често е хлъзгаво поради кал и есенна листна покривка. Сравнително полегато спускане през Малкото Копито и т.нар. „кривата пътека“, но предимно скалист/каменист терен по серпентини. Няколко панорамни площадки с гледки към кулата и столицата. Няколко табели, поставени по дърветата към кулата, в памет на алпиниста. Туристически указателни табели има само в частта на спускане.",
    "notice_en": "For well-prepared hikers. The climb goes straight up the ridge under the former Knyazhevo lift; steep, technical and often slippery with mud and leaves in spring and autumn. The descent via Malkoto Kopito is gentler but rocky, on switchbacks. Signposts exist only on the descent.",
    "history_bg": "Ежегодно от 2019 г. се провежда състезание по планинско бягане „Скоростно изкачване на Копитото“ в памет на алпиниста и зоолог Боян Петров, посвещавано на осемхилядните върхове, изкачени от него. Трасето е от р-нт „Шишарка“ до площадката под ТВ кулата, която се отваря за обществен достъп единствено тогава.",
    "marking_bg": ["Липсва (жълта лентова има само в началото)", "Указателни табели без цветна маркировка (само в частта на спускане)"],
    "marking_en": ["None (yellow stripe only at the start)", "Signposts without colour marking (descent only)"],
    "marking_swatch": "#ffd400",
    "amenities": {"fountain": True, "rest_area": True, "hut": False, "shelter": False},
    "trailheads": [
        {"role": "start", "name_bg": "Паркинг пред р-нт „Шишарка“", "name_en": "Car park at Shisharka restaurant", "maps_url": "https://maps.app.goo.gl/cv3m2Ajgs52mfSha7"},
        {"role": "start", "name_bg": "Последна спирка (Колелото) на трамвай №5 и автобус №59", "name_en": "Last stop (Koleloto) of tram 5 and bus 59", "maps_url": "https://maps.app.goo.gl/J8HcJdfhzJ45Sz4y6"},
    ],
    "status_updated": "2026-10-25",
    "recommendations_bg": [
        "Регулярно почистване на замърсяването на и около панорамната площадка на горна станция на стария лифт и запълващите се кошчета за отпадъци.",
        "Регулярни проверки на място от компетентните органи и изпълнение на правомощия за налагане на глоби на замърсяващите посетители, за което има поставена информационна табела.",
        "Прочистване на надвисналите дървета над пътеката във втората част на маршрута, тъй като представляват потенциална опасност за преминаващите туристи, особено при ветровито време или снеговалеж.",
        "Поддръжка на старите калдъръмени пътеки и отводнителните канали в първата част на маршрута.",
        "Поставяне на дървени скари над установените оводнени места във втората част на маршрута, след спускането от Копитото.",
    ],
    "points": [
        ("start", "Ресторант „Шишарка“ (старт/финал)", 682, ["42°39.3900'N, 23°14.43990'E"], "Функциониращ. Единственото място за хранене по маршрута."),
        ("fountain", "Чешма – термалната вода на кв. Княжево", 640, ["42°39.5230'N, 23°14.4780'E"], "Известната термална вода на кв. Княжево при трамвайното колело."),
        ("fountain", "Чешма в гората", 892, ["42°38.9990'N, 23°14.4350'E"], "Чешма в гората на спускане, до Беловодски път."),
        ("sport_area", "Зона за спорт и отдих", 733, ["42°39.2030'N, 23°14.4460'E"], "Съоръжения за спорт на открито, няколко пейки, вляво от пътеката."),
        ("junction", "Разклонение – Беловодски път", 863, ["42°38.7730'N, 23°14.4680'E"], "Пресичане на основния Беловодски път, което лесно може да бъде пропуснато."),
        ("junction", "Разклонение – Беловодски път", 895, ["42°38.6990'N, 23°14.4760'E"], "Пресичане на основния Беловодски път, което лесно може да бъде пропуснато."),
        ("viewpoint", "Погледно място на изкачване", 1317, ["42°38.2580'N, 23°14.5940'E"], "Непосредствено под горната точка на маршрута."),
        ("viewpoint", "Погледно място „Копитото“", 1342, ["42°38.2310'N, 23°14.5970'E"], "Горната точка на маршрута. Панорамна площадка с гледка към столицата под горната станция на стария лифт и кулата на м. Копитото. Липсват пейки."),
        ("junction", "Разклонение", 1335, ["42°38.2180'N, 23°14.5920'E"], "След панорамната площадка пътеката продължава по отклонение вдясно на старата сграда на горната станция, маркирано с указателна табела."),
        ("viewpoint", "Погледно място „Малкото Копито“", 1223, ["42°38.2920'N, 23°14.2140'E"], "Открито било сред гората. Липсват пейки."),
        ("viewpoint", "Погледно място на спускане", 1145, ["42°38.3960'N, 23°14.1470'E"], "Популярно място с гледка към града. Липсват пейки."),
    ],
    "issues": [
        ("drainage", "Повреден фрагмент от отводнителен канал", ["42°38.9440'N, 23°14.426'E"], "Ниска – вероятност от спъване.", "Изваден фрагмент от стената на отводнителен канал покрай пътеката. Създава условия за преливане на дъждовните води върху пътеката и издълбаването ѝ.", 2),
        ("trail_damage", "Повредени участъци от пътеката", ["42°38.8770'N, 23°14.4580'E"], "Ниска – вероятност от спъване.", "Извадени и/или разместени камъни от стара калдъръмена пътека. Нарушава естетическата стойност на пътеката.", 2),
        ("overgrown", "Пътека, обрасла в растителност", ["42°38.835'N, 23°14.4700'E"], "Ниска. Естетически характер.", "Участък от старата калдъръмена пътека е завзет от растителност, което е изместило и променило облика на пътеката.", 3),
        ("waste", "Неподдържани чешма, табела, кошчета", ["42°38.1780'N, 23°14.6130'E"], "Ниска. Естетически и хигиеничен характер. Не изхвърляйте отпадъци.", "Нефункционираща чешма. Замърсяване от необслужвани и препълнени кошчета за отпадъци. Стара неподдържана информационна табела.", 3),
        ("wetland", "Заблатени участъци от пътеката №1", ["42°38.1110'N, 23°14.4800'E", "42°38.1100'N, 23°14.4780'E"], "Ниска – възможно е стъпване в кал/вода или нестабилни камъни.", "Заблатяване на няколко последователни места по пътеката, където се пресичат потоците на р. Елша. Видно е, че е имало наредени камъни за стъпване, но са разместени.", 3),
        ("wetland", "Заблатени участъци от пътеката №2", ["42°38.1090'N, 23°14.4770'E", "42°38.1040'N, 23°14.4690'E"], "Ниска – възможно е стъпване в кал/вода или нестабилни камъни.", "Заблатяване на няколко последователни места по пътеката, където се пресичат потоците на р. Елша. Видно е, че е имало наредени камъни за стъпване, но са разместени.", 4),
        ("wetland", "Заблатени участъци от пътеката №3", ["42°38.1040'N, 23°14.4700'E", "42°38.1040'N, 23°14.4610'E"], "Ниска – възможно е стъпване в кал/вода или нестабилни камъни.", "Заблатяване на няколко последователни места по пътеката, където се пресичат потоците на р. Елша. Видно е, че е имало наредени камъни за стъпване, но са разместени.", 4),
        ("wetland", "Заблатени участъци от пътеката №4", ["42°38.1030'N, 23°14.4500'E"], "Ниска – възможно е стъпване в кал/вода или нестабилни камъни.", "Заблатяване на няколко последователни места по пътеката, където се пресичат потоците на р. Елша. Видно е, че е имало наредени камъни за стъпване, но са разместени.", 4),
        ("fallen_tree", "Паднали дървета над пътеката", ["42°38.1170'N, 23°14.3160'E"], "Средна – преминавайте внимателно.", "Две дървета, паднали над пътеката едно върху друго и надвиснали над нея. Необходимо е да се премахне поне едното (сухия стар дънер), т.к. има опасност от падане върху пътеката.", 5),
        ("fallen_tree", "Паднало дърво на пътеката", ["42°38.1370'N, 23°14.2570'E"], "Ниска – внимателно прескачане.", "Паднало дърво през самата пътека.", 5),
        ("fallen_tree", "Паднали дървета над пътеката", ["42°38.1570'N, 23°14.2010'E"], "Средна – да се преминава с повишено внимание.", "Счупени множество клони на съседни дървета, опасно надвиснали над пътеката, точно при разклона от м. Копитото за м. Малкото Копито.", 5),
        ("fallen_tree", "Паднало дърво над пътеката", ["42°38.5810'N, 23°14.2930'E"], "Средна – преминавайте внимателно.", "Поредното счупено и надвиснало над пътеката дърво.", 6),
    ],
}

COMMON = {
    "park_bg": "Природен парк „Витоша“", "park_en": "Vitosha Nature Park",
    "author": "Верадина Начева",
    "provider_bg": "Българска лавинна асоциация", "provider_en": "Bulgarian Avalanche Association",
    "profile_source": "Mapy.com",
}


# --------------------------------------------------------------------------- geometry
def read_track(path: Path) -> tuple[list[list[float]], dict]:
    root = ET.parse(path).getroot()
    if root.tag != "{http://www.topografix.com/GPX/1/1}gpx":
        raise ValueError(f"{path} is not a GPX 1.1 document")
    points = []
    for point in root.iterfind("g:trk/g:trkseg/g:trkpt", GPX_NS):
        ele = point.findtext("g:ele", namespaces=GPX_NS)
        points.append([float(point.get("lon")), float(point.get("lat")), float(ele) if ele else None])
    if len(points) < 2:
        raise ValueError(f"{path} has no track")
    for lon, lat, _ in points:
        if not (22.9 < lon < 23.6 and 42.4 < lat < 42.8):
            raise ValueError(f"{path}: point {lon},{lat} is outside Vitosha; not WGS84 degrees?")
    meta = {"creator": root.get("creator"), "gpx_version": root.get("version"), "recorded_points": len(points)}
    return points, meta


def local_xy(origin_lat: float):
    k_lat = 111_132.954 - 559.822 * math.cos(2 * math.radians(origin_lat))
    k_lon = 111_412.84 * math.cos(math.radians(origin_lat))
    return lambda p: (p[0] * k_lon, p[1] * k_lat)


def haversine(a, b) -> float:
    r = 6_371_008.8
    la1, lo1, la2, lo2 = map(math.radians, (a[1], a[0], b[1], b[0]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def simplify(points, tolerance, xy):
    coords = [xy(p) for p in points]
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        ax, ay = coords[start]
        bx, by = coords[end]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        best, index = -1.0, -1
        for i in range(start + 1, end):
            px, py = coords[i]
            if length == 0:
                dist = math.hypot(px - ax, py - ay)
            else:
                t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length))
                dist = math.hypot(px - ax - t * dx, py - ay - t * dy)
            if dist > best:
                best, index = dist, i
        if best > tolerance:
            keep[index] = True
            stack.extend([(start, index), (index, end)])
    return [p for p, k in zip(points, keep) if k]


def locate(point, track, cumulative, xy):
    """Distance in metres from the track and the distance along it (km)."""
    px, py = xy(point)
    best = (math.inf, 0.0)
    for i in range(len(track) - 1):
        ax, ay = xy(track[i])
        bx, by = xy(track[i + 1])
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        t = 0.0 if length == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length))
        dist = math.hypot(px - ax - t * dx, py - ay - t * dy)
        if dist < best[0]:
            best = (dist, cumulative[i] + t * (cumulative[i + 1] - cumulative[i]))
    return best[0], best[1] / 1000


def severity_level(text):
    if not text:
        return None
    lowered = text.lower()
    for prefix, level in SEVERITY_LEVELS:
        if lowered.startswith(prefix):
            return level
    raise ValueError(f"Unknown severity: {text}")


def build_trail(source: dict, gpx_dir: Path) -> dict:
    recorded, meta = read_track(gpx_dir / source["gpx"])
    xy = local_xy(sum(p[1] for p in recorded) / len(recorded))
    track = simplify(recorded, SIMPLIFY_TOLERANCE_M, xy)
    cumulative = [0.0]
    for a, b in zip(track, track[1:]):
        cumulative.append(cumulative[-1] + haversine(a, b))
    recorded_length = sum(haversine(a, b) for a, b in zip(recorded, recorded[1:]))
    elevations = [p[2] for p in recorded if p[2] is not None]

    pois, distances = [], []
    placeholder_counts: dict[str, int] = {}
    all_coords = [item[3] for item in source["points"]] + [item[2] for item in source["issues"]]
    for coords in all_coords:
        for text in coords:
            placeholder_counts[text] = placeholder_counts.get(text, 0) + 1

    def make(kind, title, coords, extra, group):
        if kind not in KINDS:
            raise ValueError(f"Unknown kind {kind}")
        for index, text in enumerate(coords):
            lonlat = ddm(text)
            off, along = locate(lonlat, track, cumulative, xy)
            on_track = off <= ON_TRACK_M
            placeholder = placeholder_counts[text] > 2 and not on_track
            if on_track:
                distances.append(off)
            entry = {
                "id": f"{source['id']}:{group}-{len(pois) + 1:03d}",
                "group": group, "kind": kind, "title_bg": title,
                # A coordinate repeated across unrelated far-away entries is a template
                # placeholder in the PDF: keep the text, never draw it.
                "coordinates": None if placeholder else lonlat,
                "source_coordinates": text.replace("‘", "'"),
                "distance_from_track_m": round(off),
                "along_track_km": round(along, 2) if on_track else None,
                **extra,
            }
            if len(coords) > 1:
                entry["part"] = f"{index + 1}/{len(coords)}"
            if not on_track:
                entry["coordinate_issue"] = "repeated_placeholder" if placeholder else "off_track"
            pois.append(entry)

    for kind, title, elevation, coords, description in source["points"]:
        make(kind, title, coords, {"elevation_m": elevation, "description_bg": description}, "point")
    for kind, title, coords, severity, description, page in source["issues"]:
        make(kind, title, coords, {
            "description_bg": description, "severity_bg": severity, "severity": severity_level(severity),
            "resolved": False, "status_updated": source["status_updated"], "pdf_page": page,
        }, "issue")
    for index, entry in enumerate(pois):
        entry["id"] = f"{source['id']}:{entry['group']}-{index + 1:03d}"

    start, finish = track[0], track[-1]
    trail = {key: value for key, value in source.items() if key not in {"points", "issues", "gpx"}}
    trail.update({
        "start": {"coordinates": [round(start[0], 6), round(start[1], 6)], "elevation_m": round(start[2]) if start[2] is not None else None},
        "finish": {"coordinates": [round(finish[0], 6), round(finish[1], 6)], "elevation_m": round(finish[2]) if finish[2] is not None else None},
        "bbox": [round(min(p[0] for p in track), 6), round(min(p[1] for p in track), 6), round(max(p[0] for p in track), 6), round(max(p[1] for p in track), 6)],
        "track": {
            "crs": "EPSG:4326", "source": "gpx", "source_name": source["gpx_source_name"],
            "creator": meta["creator"], "recorded_points": meta["recorded_points"], "published_points": len(track),
            "simplify_tolerance_m": SIMPLIFY_TOLERANCE_M,
            "measured_length_km": round(recorded_length / 1000, 2),
            "measured_elevation_min_m": round(min(elevations)), "measured_elevation_max_m": round(max(elevations)),
            "passport_points_median_offset_m": round(sorted(distances)[len(distances) // 2]) if distances else None,
            "coordinates": [[round(p[0], 6), round(p[1], 6), round(p[2], 1) if p[2] is not None else None] for p in track],
        },
        "pois": pois,
    })
    return trail


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--gpx-dir", required=True, type=Path)
    args = parser.parse_args()
    trails = [build_trail(source, args.gpx_dir) for source in (BISTRITSA, KOPITOTO)]
    document = {
        "schema_version": 1,
        "crs": "EPSG:4326",
        "coordinate_order": "longitude, latitude[, elevation]",
        **COMMON,
        "trails": trails,
    }
    OUTPUT.write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    for trail in trails:
        issues = [p for p in trail["pois"] if p.get("coordinate_issue")]
        print(f"{trail['id']}: {len(trail['pois'])} POIs, {len(issues)} without usable coordinates, "
              f"track {trail['track']['recorded_points']} -> {trail['track']['published_points']} points, "
              f"{trail['track']['measured_length_km']} km (passport {trail['facts']['length_km']} km), "
              f"median POI offset {trail['track']['passport_points_median_offset_m']} m")
        for p in issues:
            print(f"   ! {p['title_bg']} {p['source_coordinates']} {p['distance_from_track_m']} m {p['coordinate_issue']}")
    print(f"wrote {OUTPUT.relative_to(ROOT)} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()

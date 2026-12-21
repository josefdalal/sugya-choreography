# כוריאוגרפיה של שיח – פיילוט

בחינת היתכנות בקוד למיצב הקינטי: לוח עגול ברדיוס 60 ס"מ, כדור לכל קול בסוגיה, ותנועה שנגזרת מסוג האמירה. השלב הזה הוא מודל עקרוני ולא עיצוב סופי.

## הרצה מקומית

אין שלב בנייה. מגישים את התיקייה בשרת סטטי כלשהו ופותחים בדפדפן:

    python -m http.server 8000
    # http://localhost:8000

`node tools/build_single.mjs` מפיק את `dist/index.html`, קובץ יחיד של לוח הסצנה בלבד: הקוד, העיצוב, הסצנות וההחלטות מוטמעים, אבל לא קובצי ההקראה (`data/audio/*.mp3`), והקישורים לעמודים האחרים מוסרים. בלי השרת, הקראה מוקלטת לא תתנגן. הבנייה מריצה `npx -y esbuild@0.24.0`, כלומר צריכה רשת בפעם הראשונה. האתר המלא (ארבעת העמודים) מתפרסם מ-GitHub Pages, לא מהקובץ הזה.

## מבנה

- `src/geometry.js` – מילימטרים, מרכז הלוח בראשית, עקומות Catmull-Rom ודגימה לפי אורך קשת.
- `src/scene.js` – קולות, מיפוי גודל (תקופה, דור, מספר קשתות יוצאות, אחיד, ידני) ומיקומי בית וחניה.
- `src/motion.js` – הדקדוק: פרדיקט → תבנית תנועה → מסלולים מתוזמנים. אחר כך כל ציר הזמן מסומלץ פעם אחת ב־60 דגימות לשנייה (`BAKE_RATE`; קצב התצוגה בדפדפן נפרד ממנו), והכדורים מוחזקים במרחק של 8 מ"מ לפחות זה מזה: הכדור המהיר יותר מפנה דרך ומחליק סביב האחר.
- `src/board.js` – הלוח, החול, החריצים, שכבת הקשרים (במקום ההקרנה), הכדורים והמגרפה.
- `src/audio.js` – סאונד בסיסי: גובה צליל לכל קול לפי דור (מוקדם = נמוך, סתמא גבוה, בת קול הכי גבוה); המרווח בין הדובר לנמען לפי משפחת הפרדיקט (challenge טריטון, respond קווינטה, transmit הד, disputes שני צלילים פועמים, rules_like אוקטבה); והקראת הציטוט ב־he-IL אם יש קול עברי בדפדפן.
- `src/editor.js` – עורך המסלולים. מסלול יחסי נמתח בין הדובר לנמען, ומסלול מוחלט נקבע במילימטרים.
- `data/scenes/` – סצנות בפורמט שלנו (`sugya-choreography/scene@3`: הקשתות, הצדדים, המהלכים והקטעים של ווקסמן כפי שהם תחת `waxman`, וידע על כל קול עם מקורו תחת `knowledge`/`placement`, D27). כל 27 הסצנות בפורמט הזה.
- `tools/import_girsology.py` – מפיק סצנה מעותק מקומי של girsology_resources. כל פעימה היא קשת אחת משכבת "מי ומי" של ווקסמן.

## הנתונים והגבלות השימוש

הנתונים מבוססים על Girsology של פרופ' יהושע ווקסמן, לשימוש אקדמי. האתר לא מתחבר לריפו שלו בשום שלב. סקריפט הייבוא קורא עותק מקומי, והריפו שלו לא נכנס לריפו הזה (ראו ‎`.gitignore`). לריפו נכנס רק קובץ הסצנה הנגזר, עם קרדיט.

    python tools/import_girsology.py --root girsology_resources/girsology_resources-main \
      --masechet eruvin --sugya eruvin.sugya025 --from-seg 13b.10 --to-seg 13b.14 \
      --id eruvin-13b-elu-veelu --title "אלו ואלו – עירובין יג ע\"ב" \
      --out data/scenes/eruvin-13b-elu-veelu.json

הסקריפט צריך רק את הקבצים האלה מתוך ה־zip (אין צורך לחלץ את כולו):
`main/<מסכת>/interactions/<sugyaId>.json` ו־`main/<מסכת>/<דף>/core_daf.json` לכל דף בטווח.

מה אנחנו לוקחים, לכל דף, מתוך `main/<מסכת>/<דף>/`:

| קובץ | מה יש בו | שימוש בפיילוט |
|---|---|---|
| `<מסכת>/interactions/<sugyaId>.json` | שכבת "מי ומי": סגמנטים, מהלכים (moves), קשתות סוכן ← נמען עם פרדיקט (challenge / respond / transmit / align / inquire / social / interpret), stance, ודאות ותקציר; צדדים, עמדות ושאלה מניעה | הפעימות עצמן: דובר, נמען, פרדיקט ו־stance |
| `<דף>/core_daf.json` | שורות הגמרא עם סימון שמות: מזהה סמכות, תנא או אמורא, ודור | תקופה ודור לכל קול |
| `<דף>/discourse_roles.json` | תפקיד שיח לכל משפט (probe / respond / adduce / assert) | בלוח הסצנה לא בשימוש. בישות בת קול: הסיווג הראשי של המשפט שבו היא נאמרת (D17), עם הטווח וסימון drNote כשהטווח אינו מכיל את המילים |
| `<מסכת>/interaction_endpoints.json` | מזהי סמכות לכל קשת, כשנפתרו | זהות הקול: שני כינויים עם אותו authorityId הם קול אחד (D15). התכונות מסמן השם ב־core_daf |

שכבות קיימות שלא נמצאות בשימוש כרגע: ברמת הדף `parallel_de`, `parallel_he`, `audio_timings`, `rashba`, `rashi_recension`, `rif_coverage`, `rosh_coverage`, `torah_ohr_hechadash`; ברמת המסכת `svara/` (גרפי טיעון לסוגיות נבחרות), `sugya_index.json`; וברמה הכללית `kg/bavli_interactions/<authorityId>.json` (כל האינטראקציות של חכם לאורך הבבלי), `seder-hadorot/`, `hyman/` (תולדות תנאים ואמוראים), `thesaurus/`, `prosodic_trees/`. השכבות האלה מתאימות לשלב הבא: לדוגמה, kg יכול לתת לכל כדור "זיכרון" של יחסיו עם חכמים אחרים מחוץ לסוגיה.

הסתייגות: זיהוי השמות ב־core_daf שגוי לפעמים (למשל "ומרבה" זוהה כרבה בר נחמני בעירובין יג ע"ב), ותפקידי השיח ב־discourse_roles מסומנים כלא־מבוקרים. כל פעימה ניתנת לעריכה בממשק, ועריכה מסומנת כקידוד ידני.

מקורות חיצוניים שהממשק של Girsology נשען עליהם (נמצאו בקוד האתר ולא נבדקו לעומק): ספריא (טקסט ותרגום שטיינזלץ), אוצר כתבי היד של הגניזה (fjms.genizah.org), ויקיטקסט, יוטיוב (שיעורים), ושרת API שדורש התחברות (api.girsology.com). את השרת הזה אנחנו לא קוראים.

## ישות לאורך הקורפוס: בת קול

שלושה עמודים: `index.html` (לוח של סצנה אחת), `entity.html` (ישות אחת לאורך כל הבבלי), `atlas.html` (כל הסיומות זו לצד זו).

הקבצים קבועים ונשמרים בריפו. האתר לא קורא את הנתונים של ווקסמן בזמן אמת.

- `data/entities/bat-kol/entity.json`, `events.csv`, `mentions.csv`: האירועים המקודדים (קשתות שבהן בת קול היא צד) וההופעות בטקסט שלא קודדו.
- `data/entities/bat-kol/findings.json`: הממצאים, שכתבנו בעצמנו.
- `data/scenes/bk/*.json`: סצנה לכל קבוצה של קשתות, לפי כלל חלון אחד (כל קטע ±2).
- `data/renders/<scene>/<reading>.jpg`: תמונת הסיום של כל סצנה בכל קריאה.

בנייה מחדש, מתוך עותק מקומי של girsology_resources:

```
python3 tools/build_bat_kol.py --root <folder containing main/> --scan <bat_kol_scan.json>
node tools/render_ends.mjs        # השרת המקומי צריך לרוץ על :8765
```

מה שייך לנו ולא לווקסמן: כלל החלון, סיווג התפקיד (לפי מילות מפתח), קבוצות המקבילות (דמיון טקסט) והשדה `sceneFinding`. השדה הזה אומר מה נמצא בחלון הסצנה כלפי בת הקול (קשת קושיה, קשת שאלה, או אף אחת), ולא מה עלה בגורל דבריה (D29). הופעה בטקסט בלי קשת שלה באותו קטע נרשמת ב-mentions גם כשהיא בתוך חלון של סצנה (`inSceneWindow`, D30). לכל מונה ב-`counts` יש יחידה משלו ב-`units`.

הסריקה (`bat_kol_scan.json`) נעשית במחשב של יוסף ונשמרת ב-`girsology_resources/_scan/` (לא בריפו). בנייה מחדש מאותו עותק ואותה סריקה נותנת קבצים זהים בבית (נבדק ב-21.12.2026).

d3-force (רישיון ISC) כלול ב-`src/vendor/` ומשמש את קריאת הרשת, עם הפרמטרים של ה-Sage graph של ווקסמן.

## ציר הזמן של החכמים (`timeline.html`)

כל 2,342 הדמויות שבגרף החכמים של ווקסמן (`kg/explorerGraph.json`), לפי הדור שהוא נותן ולא לפי מסכת. רבדים: דור, סוג והערה (ווקסמן); קשרים (הגרף שלו); ביוגרפיה, מקומות ותאריכים במניין שטרות (היימן, דרך `bio/` ו־`hyman/` שלו); שנים משוערות לכל דור (ספריא, שכבה נפרדת, `data/people/sefaria-periods.json`). ההחלטות: D18–D20 ב־`data/decisions.json`.

    python tools/build_people.py --root girsology_resources/_scan/girsology_resources-main \
      --periods data/people/sefaria-periods.json --out data/people

הצלבה (D21–D23): `data/people/sources/` שומר את הרשומות של ספריא (talmudic-people) ושל ויקידאטה כפי שנמשכו, ו־`tools/build_crosswalk.py` מציע התאמות לפי שם עברי לחכמי ווקסמן ובודק את הדור מול ספריא:

    python tools/build_crosswalk.py

## Before every push

`python3 tools/stamp.py` stamps every page with an import map of `?v=<hash>` per module, so a returning browser never runs old code against new data.

# Naap: blouse orders by voice

**Tape dono haath mein. Naap phone mein.**

India has nearly 11 million custom tailors, 8 million of them women, and nine in ten women tailors stitch from home (Data For India, analysis of PLFS 2025). While measuring, both hands hold the tape, so the tailor puts it down after every number or calls numbers out to someone who writes them. Digits get swapped, slips get lost, and regular customers are measured again every visit.

Naap lets the tailor take the whole order by speaking, in Hindi and Hinglish, the way she already calls out numbers:

1. "Naya order, Sunita ji, blouse." The app asks for the phone number and reads it back.
2. "Chest chautees, kamar saadhe ikattees, shoulder chaudah, baju gyarah, gala aage saat, peeche nau." Each value lands on a blouse diagram.
3. "Ho gaya." The app asks only for what is missing: "Armhole nahi mila. Kitna?"
4. A number that does not fit is questioned before it is saved: "Shoulder 40 suna. 14 toh nahi?"
5. "Peeche deep U, dori wala, maroon piping, lining customer ki." Saved as design tags.
6. "Delivery shukravaar, advance teen sau." The app works out the date and balance.
7. The full order is read back. "Theek hai, bhej do" creates the customer's slip with a WhatsApp link.
8. "Order saintalees taiyaar" sends the ready message. "Sunita ji ka purana naap nikalo, kamar ek inch badhao" makes a repeat order without measuring again.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000 in **Google Chrome** and press **Mic chalu karein**. No keys are needed: without a key Naap uses Chrome's built-in Hindi speech recognition and voice. No mic? Type the same phrases in the box at the bottom, or press **Demo chalao** to run the whole order.

Without Docker: `node server.js` (Node 18 or later, no npm install needed).

## Voice engines

| Mode | Speech to text | Text to speech | Needs |
|---|---|---|---|
| Default | Chrome Web Speech API, `hi-IN` | Browser `speechSynthesis`, Hindi voice | Chrome, internet |
| With key | Sarvam `saaras:v4` via `/api/stt` | Sarvam `bulbul:v4-flash` via `/api/tts` | `SARVAM_API_KEY` |

Keys stay on the server; the browser never sees them. Copy `.env.example` to `.env` to add one. Without a key, `/api/stt` and `/api/tts` answer `503 key not set` and the app falls back to the browser.

## How it handles things going wrong

- **Numbers are parsed in code, never by an LLM.** `public/parser.js` understands Hindi number words in Roman and Devanagari, digits, English ("thirty four"), and fractions (sawa +¼, saadhe +½, paune −¼, dedh, dhai).
- **Sound-alikes are questioned, never guessed.** 14/34/40, 15/35/50, 7/16/60, 3/30 and 19/29/39 are checked against each field's range; a value that does not fit is held amber until the tailor confirms.
- **Cross-checks:** kamar must sit 1–8 inches under chest; a value 1.5 inches or more off the customer's last order is confirmed.
- **"peeche" means two things:** "peeche nau" is back-neck depth, "peeche deep U" is a design note.
- **Hands-free:** after one tap the mic stays on; the app stops listening while it speaks. Commands: "ho gaya", "galat hai", "dobara bolo", "ruko", "chalo".
- **8 seconds of quiet** while measuring moves on to the missing-field questions.

## Code

```
server.js            Node http server, static files, Sarvam proxy (no dependencies)
public/parser.js     Hindi/Hinglish parser: numbers, fields, design, money, dates, commands, checks
public/app.js        Voice loop, order state machine, readback, slip, repeat orders
public/index.html    Single-screen UI with the blouse diagram
test/parser.test.js  11 tests: npm test
docs/                Pitch deck PDF
```

Orders and customers are stored on the tailor's own device (localStorage).

## Built with Wispr Flow

The team used Wispr Flow to voice our Round 1 idea, prompt and impact answers, and to dictate specs and test phrases in Hindi and English while building.

## Next

Old-blouse measuring ("aadha ya poora?"), Marathi and Tamil slips, WhatsApp Cloud API templates for automatic sending, and offline recording with transcription when the signal returns.

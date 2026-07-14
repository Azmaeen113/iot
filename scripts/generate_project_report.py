#!/usr/bin/env python3
"""Generate a compact, colourful Word project report for the IoT Smart Saline Stand."""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor, Cm
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT_DOCX = ROOT / "docs" / "Smart_Saline_Stand_Project_Report.docx"
OUT_DOCX_ALT = ROOT / "docs" / "Smart_Saline_Stand_Project_Report_new.docx"
ASSETS = ROOT / "docs" / "report-assets"
ASSETS.mkdir(parents=True, exist_ok=True)


def font(size, bold=False):
    candidates = [
        r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
        r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def save(img, name):
    path = ASSETS / name
    img.save(path, "PNG")
    return path


def diagram_architecture():
    w, h = 900, 420
    img = Image.new("RGB", (w, h), "#0B1F33")
    d = ImageDraw.Draw(img)
    boxes = [
        (30, 140, 250, 300, "#1D4ED8", "ESP32 Bedside\nHX711 · LEDs\nFingerprint · Mic"),
        (330, 40, 570, 180, "#0F766E", "Firebase RTDB\nbeds · tasks\nstaff · devices"),
        (330, 240, 570, 380, "#7C2D12", "Voice API :8787/8788\nWhisper + Ollama"),
        (650, 140, 870, 300, "#4C1D95", "React Dashboard\nSaline · Voice\nEntity Tasks"),
    ]
    for x1, y1, x2, y2, c, t in boxes:
        d.rounded_rectangle([x1, y1, x2, y2], radius=18, fill=c, outline="#E2E8F0", width=2)
        d.multiline_text((x1 + 18, y1 + 36), t, fill="white", font=font(18, True), spacing=6)
    # arrows
    for pts in [
        [(250, 200), (330, 120)],
        [(250, 240), (330, 300)],
        [(570, 110), (650, 190)],
        [(570, 300), (650, 230)],
    ]:
        d.line(pts, fill="#FDE68A", width=4)
    d.text((220, 12), "System Architecture", fill="#F8FAFC", font=font(28, True))
    return save(img, "arch.png")


def diagram_pins():
    w, h = 900, 520
    img = Image.new("RGB", (w, h), "#F8FAFC")
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([320, 60, 580, 460], radius=20, fill="#1E293B", outline="#0EA5E9", width=3)
    d.text((370, 80), "ESP32 DevKit V1", fill="#38BDF8", font=font(20, True))
    pins = [
        ("HX711 DOUT/SCK", "GPIO 4 / 2", "#0369A1"),
        ("LED Doctor", "GPIO 27", "#7C3AED"),
        ("LED Nurse", "GPIO 26", "#2563EB"),
        ("LED Utility", "GPIO 25", "#CA8A04"),
        ("LED Food", "GPIO 33", "#16A34A"),
        ("FP RX / TX", "GPIO 16 / 17", "#DC2626"),
        ("INMP441 SCK/WS/SD", "14 / 15 / 32", "#0D9488"),
        ("PTT Button", "GPIO 13 → GND", "#EA580C"),
    ]
    y = 120
    for name, pin, col in pins:
        d.rounded_rectangle([40, y, 300, y + 36], radius=8, fill=col)
        d.text((52, y + 8), name, fill="white", font=font(14, True))
        d.line([(300, y + 18), (320, y + 18)], fill=col, width=3)
        d.text((350, y + 8), pin, fill="#E2E8F0", font=font(14, True))
        y += 42
    d.text((40, 20), "Canonical Pin Map (arduino ide/sample)", fill="#0F172A", font=font(22, True))
    d.text((40, 480), "Fingerprint VCC→5V · INMP441 VDD→3.3V · LEDs via 220Ω", fill="#475569", font=font(13))
    return save(img, "pins.png")


def diagram_wiring():
    w, h = 920, 460
    img = Image.new("RGB", (w, h), "#FFFFFF")
    d = ImageDraw.Draw(img)
    d.text((20, 12), "Component Wiring Snapshot", fill="#0F172A", font=font(22, True))
    modules = [
        (20, 60, "#FEF3C7", "HX711 + Load Cell\nVCC 3.3V · GND\nDOUT→4 · SCK→2"),
        (240, 60, "#DBEAFE", "4× Entity LEDs\nAnode→GPIO\nCathode→220Ω→GND"),
        (460, 60, "#FCE7F3", "R307/AS608 FP\nVCC 5V · GND\nTX→16 · RX→17"),
        (680, 60, "#D1FAE5", "INMP441 Mic\nVDD 3.3V · L/R→GND\nSCK14 WS15 SD32"),
        (140, 250, "#FFEDD5", "PTT Switch\nGPIO13 ↔ GND\nINPUT_PULLUP"),
        (420, 250, "#E0E7FF", "Voice PC Backend\nHTTP 8787 · TCP 8788\nSame Wi‑Fi as ESP32"),
    ]
    for x, y, c, t in modules:
        d.rounded_rectangle([x, y, x + 200, y + 140], radius=14, fill=c, outline="#334155", width=2)
        d.multiline_text((x + 14, y + 28), t, fill="#0F172A", font=font(14, True), spacing=5)
    return save(img, "wiring.png")


def diagram_voice_flow():
    w, h = 960, 280
    img = Image.new("RGB", (w, h), "#0F172A")
    d = ImageDraw.Draw(img)
    steps = [
        (20, "#2563EB", "1. Hold PTT\nI2S mic PCM"),
        (200, "#0891B2", "2. Stream\nTCP :8788"),
        (380, "#7C3AED", "3. Whisper\ntranscript"),
        (560, "#C2410C", "4. Ollama\nqwen2.5 role"),
        (740, "#15803D", "5. Firebase\ntask + LED"),
    ]
    for x, c, t in steps:
        d.rounded_rectangle([x, 70, x + 160, 210], radius=16, fill=c)
        d.multiline_text((x + 18, 110), t, fill="white", font=font(16, True), spacing=6)
        if x < 740:
            d.polygon([(x + 168, 130), (x + 188, 140), (x + 168, 150)], fill="#FDE68A")
    d.text((20, 20), "Voice Working Flow", fill="#F8FAFC", font=font(24, True))
    d.text((20, 240), "Rule: never assign doctor from patient voice → nurse + escalate", fill="#FDE68A", font=font(13))
    return save(img, "voice_flow.png")


def diagram_llm():
    w, h = 900, 300
    img = Image.new("RGB", (w, h), "#ECFDF5")
    d = ImageDraw.Draw(img)
    d.text((20, 16), "Local LLM Classification Path", fill="#065F46", font=font(22, True))
    boxes = [
        (30, 80, "#1D4ED8", "Audio WAV"),
        (220, 80, "#7C2D12", "Whisper\n(cloud STT)"),
        (410, 80, "#4C1D95", "Ollama\nqwen2.5:3b"),
        (600, 80, "#0F766E", "JSON role\nnurse/food/\nutility/none"),
        (790, 80, "#B45309", "Task +\nentityLED"),
    ]
    for x, y, c, t in boxes:
        d.rounded_rectangle([x, y, x + 150, y + 150], radius=12, fill=c)
        d.multiline_text((x + 16, y + 40), t, fill="white", font=font(14, True), spacing=4)
    return save(img, "llm.png")


def diagram_web():
    w, h = 900, 320
    img = Image.new("RGB", (w, h), "#EEF2FF")
    d = ImageDraw.Draw(img)
    d.text((20, 16), "Web Dashboard Map", fill="#312E81", font=font(22, True))
    pages = [
        (30, 70, "Overview", "Beds · devices\nVoice live feed"),
        (210, 70, "Room / Bed", "Saline gauge\nAdmit · calibrate"),
        (390, 70, "Entity", "Nurse/Doctor/\nUtility/Food tasks"),
        (570, 70, "Fingerprint", "Enroll · test\nLED / buzzer"),
        (750, 70, "Staff", "CRUD · stats\ncharts"),
    ]
    for x, y, title, body in pages:
        d.rounded_rectangle([x, y, x + 160, y + 200], radius=14, fill="white", outline="#6366F1", width=3)
        d.text((x + 16, y + 20), title, fill="#4338CA", font=font(16, True))
        d.multiline_text((x + 16, y + 70), body, fill="#1E1B4B", font=font(13), spacing=4)
    return save(img, "web.png")


def set_cell_shading(cell, hex_color):
    tc = cell._tePr if hasattr(cell, "_tePr") else cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), hex_color)
    shd.set(qn("w:val"), "clear")
    tc.append(shd)


def shade(cell, color):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), color)
    shd.set(qn("w:val"), "clear")
    tcPr.append(shd)


def add_heading(doc, text, level=1, color=RGBColor(0x0F, 0x17, 0x2A)):
    p = doc.add_heading(text, level=level)
    for run in p.runs:
        run.font.color.rgb = color
    return p


def add_code(doc, text):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.font.name = "Consolas"
    run.font.size = Pt(8)
    run.font.color.rgb = RGBColor(0x11, 0x27, 0x4B)
    pf = p.paragraph_format
    pf.space_before = Pt(2)
    pf.space_after = Pt(6)
    # light blue background via shading on paragraph
    pPr = p._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:fill"), "E0F2FE")
    shd.set(qn("w:val"), "clear")
    pPr.append(shd)
    return p


def add_table(doc, headers, rows, header_color="1D4ED8"):
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.style = "Table Grid"
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.text = h
        shade(cell, header_color)
        for p in cell.paragraphs:
            for r in p.runs:
                r.font.bold = True
                r.font.size = Pt(9)
                r.font.color.rgb = RGBColor(255, 255, 255)
    for ri, row in enumerate(rows):
        for ci, val in enumerate(row):
            cell = table.rows[ri + 1].cells[ci]
            cell.text = str(val)
            if ri % 2 == 0:
                shade(cell, "F1F5F9")
            for p in cell.paragraphs:
                for r in p.runs:
                    r.font.size = Pt(8)
    doc.add_paragraph()
    return table


def add_body(doc, text, size=9):
    p = doc.add_paragraph(text)
    for r in p.runs:
        r.font.size = Pt(size)
    return p


def add_bullets(doc, items, size=8):
    for b in items:
        p = doc.add_paragraph(b, style="List Bullet")
        for r in p.runs:
            r.font.size = Pt(size)


def diagram_impact():
    w, h = 920, 340
    img = Image.new("RGB", (w, h), "#FFF7ED")
    d = ImageDraw.Draw(img)
    d.text((20, 14), "Hospital Impact — Who Benefits", fill="#9A3412", font=font(22, True))
    cards = [
        (20, 60, "#2563EB", "Patients", "Faster help\nBangla/English voice\nFewer empty IVs"),
        (250, 60, "#0F766E", "Nurses", "Role queues\nBed LEDs\nFingerprint log"),
        (480, 60, "#7C3AED", "Doctors", "Less noise\nEscalation only\nClinical focus"),
        (710, 60, "#B45309", "Hospital", "Low-cost IoT\nLive ward view\nQuality trail"),
    ]
    for x, y, c, title, body in cards:
        d.rounded_rectangle([x, y, x + 200, y + 240], radius=16, fill=c)
        d.text((x + 18, y + 24), title, fill="white", font=font(18, True))
        d.multiline_text((x + 18, y + 80), body, fill="#F8FAFC", font=font(14, True), spacing=6)
    return save(img, "impact.png")


def build():
    arch = diagram_architecture()
    pins = diagram_pins()
    wiring = diagram_wiring()
    voice = diagram_voice_flow()
    llm = diagram_llm()
    web = diagram_web()
    impact = diagram_impact()

    doc = Document()
    section = doc.sections[0]
    section.top_margin = Cm(1.2)
    section.bottom_margin = Cm(1.2)
    section.left_margin = Cm(1.4)
    section.right_margin = Cm(1.4)

    title = doc.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = title.add_run("IoT Smart Saline Stand & Bedside Table")
    r.bold = True
    r.font.size = Pt(20)
    r.font.color.rgb = RGBColor(0x1D, 0x4E, 0xD8)

    sub = doc.add_paragraph()
    sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    s = sub.add_run("Compact Project Report  ·  ESP32 + Firebase + React + Local LLM\nAuthor: Azmaeen113")
    s.font.size = Pt(10)
    s.font.color.rgb = RGBColor(0x33, 0x41, 0x55)

    add_heading(doc, "1. Purpose", 1, RGBColor(0x1D, 0x4E, 0xD8))
    add_body(
        doc,
        "Hospital bedside prototype: monitor saline bag weight, route patient voice requests "
        "(Bangla/English) to Nurse / Utility / Food staff, verify staff with fingerprint, "
        "and show live status on a React nurse-station dashboard.",
    )

    add_heading(doc, "2. Importance & Why It Matters", 1, RGBColor(0xBE, 0x12, 0x3C))
    add_body(
        doc,
        "Busy wards suffer from empty saline bags, silent patient needs, and unclear who should "
        "respond. This project turns the bedside into a connected care point: sensors watch IV "
        "fluid, patients speak requests, AI assigns the right role, and the nursing station sees "
        "everything live — without flooding doctors with every bedside ask. Built for high-load, "
        "mixed-language hospital settings with low-cost hardware.",
        8,
    )

    add_heading(doc, "3. Key Features & Functionalities", 1, RGBColor(0x0E, 0x74, 0x90))
    add_table(
        doc,
        ["Feature", "Function"],
        [
            ["Smart saline monitor", "Weight % + low-bag nurse alert + LED"],
            ["Bedside voice (BN/EN)", "PTT mic → Whisper → local LLM role"],
            ["Safe medical routing", "Never doctor-direct; escalate via nurse"],
            ["Entity LEDs", "Doctor/Nurse/Utility/Food at bed"],
            ["Fingerprint ID", "Complete tasks + clear LED + stats"],
            ["Live dashboard", "Beds, saline, voice feed, entity boards"],
            ["Local LLM", "Ollama qwen2.5 on hospital PC"],
            ["Realtime Firebase", "ESP32 ↔ cloud ↔ React stay in sync"],
        ],
        "0E7490",
    )

    add_heading(doc, "4. Significance for Hospitals & Medical Systems", 1, RGBColor(0x9A, 0x34, 0x12))
    doc.add_picture(str(impact), width=Inches(6.2))
    add_bullets(
        doc,
        [
            "Patients: faster contextual help; Bangla/English voice; fewer unnoticed empty IVs.",
            "Nurses: role-based queues + bed LEDs instead of one overloaded call bell.",
            "Doctors: shielded from food/utility noise; see only escalated clinical urgency.",
            "Admin: low-cost digital ward step; live visibility; request/completion trail.",
            "System-level: call-bell culture → structured digital triage (IoT + AI + identity).",
            "Fits teaching hospitals / smart-bed pilots without replacing the whole HIS.",
        ],
    )

    add_heading(doc, "5. Architecture", 1, RGBColor(0x0F, 0x76, 0x6E))
    doc.add_picture(str(arch), width=Inches(6.2))

    add_heading(doc, "6. Hardware Pin Diagram", 1, RGBColor(0x7C, 0x2D, 0x12))
    doc.add_picture(str(pins), width=Inches(6.2))
    add_table(
        doc,
        ["Component", "GPIO / Power", "Notes"],
        [
            ["HX711 DOUT / SCK", "4 / 2 · 3.3V", "Load cell weight"],
            ["LED Doctor/Nurse/Utility/Food", "27 / 26 / 25 / 33", "220Ω to GND"],
            ["Fingerprint RX / TX", "16 / 17 · VCC 5V", "R307 / AS608"],
            ["INMP441 SCK / WS / SD", "14 / 15 / 32 · 3.3V", "L/R → GND"],
            ["PTT button", "13 → GND", "INPUT_PULLUP"],
        ],
        "7C2D12",
    )

    add_heading(doc, "7. Wiring & Circuit Connections", 1, RGBColor(0x4C, 0x1D, 0x95))
    doc.add_picture(str(wiring), width=Inches(6.2))
    add_body(
        doc,
        "Common GND for all modules. Never put INMP441 on 5V. Fingerprint modules usually need 5V. "
        "During ESP32 flash, disconnect HX711 from GPIO2 if upload fails.",
        8,
    )

    add_heading(doc, "8. Voice + Local LLM Working Flow", 1, RGBColor(0xC2, 0x41, 0x0C))
    doc.add_picture(str(voice), width=Inches(6.2))
    doc.add_picture(str(llm), width=Inches(6.2))
    add_code(
        doc,
        "// secrets.h (TCP stream build)\n"
        '#define VOICE_SERVER_IP   "192.168.0.168"\n'
        "#define VOICE_SERVER_PORT 8788\n"
        '#define VOICE_API_KEY     "saline-voice-demo-key"',
    )
    add_code(
        doc,
        "# classify.js — local role assignment\n"
        'entity ∈ {nurse, utility, food, none}  // never "doctor"\n'
        'if needs doctor → entity=nurse, escalationSuggested="doctor"\n'
        "source: local-llm | local-llm+rules | fallback-rules",
    )

    add_heading(doc, "9. Firmware Snippets", 1, RGBColor(0x15, 0x80, 0x3D))
    add_code(
        doc,
        "// config.h (canonical DevKit)\n"
        "#define HX711_DOUT_PIN 4\n#define HX711_SCK_PIN  2\n"
        "#define LED_DOCTOR_PIN 27\n#define LED_NURSE_PIN  26\n"
        "#define LED_UTILITY_PIN 25\n#define LED_FOOD_PIN   33\n"
        "#define FP_RX_PIN 16\n#define FP_TX_PIN 17\n"
        "#define I2S_SCK_PIN 14\n#define I2S_WS_PIN 15\n#define I2S_SD_PIN 32\n"
        "#define VOICE_BTN_PIN 13",
    )
    add_code(
        doc,
        "// Saline alert idea\n"
        "percent = currentWeight / initialWeight * 100;\n"
        "if (percent < LOW_SALINE_THRESHOLD_PCT) createNurseTask + LED nurse;",
    )

    add_heading(doc, "10. Web Dashboard", 1, RGBColor(0x43, 0x38, 0xCA))
    doc.add_picture(str(web), width=Inches(6.2))
    add_code(
        doc,
        "Routes: /login · / · /room/:id · /entity/:role · /fingerprints · /staff\n"
        "Live: Firebase onValue → SalineGauge, VoiceLiveFeed, TaskCard\n"
        "Stack: React + Vite + Tailwind + Firebase SDK",
    )

    add_heading(doc, "11. Firebase Data (compact)", 1, RGBColor(0xB4, 0x53, 0x09))
    add_code(
        doc,
        "beds/{bedId}/saline, entityLEDs, lastVoice, patient\n"
        "tasks/{id}  staff/{id}  devices/{ESP32-BED-A101}\n"
        "voiceMessages/{id}  demo bed: bed-a101  device: ESP32-BED-A101",
    )

    add_heading(doc, "12. Run / Demo (short)", 1, RGBColor(0x0E, 0x74, 0x90))
    add_code(
        doc,
        "# Terminal 1 — Ollama already running with qwen2.5:3b-instruct\n"
        "cd backend/voice-api && npm start          # :8787 HTTP + :8788 TCP\n"
        "cd webapp && npm run dev                  # :5173\n"
        "# Flash arduino ide/sample (or sample-portable TCP build)\n"
        "# Hold PTT → speak → release → task + LED",
    )

    add_heading(doc, "13. Business Rules", 1, RGBColor(0xBE, 0x12, 0x3C))
    add_bullets(
        doc,
        [
            "Patient voice never creates a Doctor task directly.",
            "Medical urgency → Nurse task + escalationSuggested: doctor.",
            "Greeting / noise → entity none (no task).",
            "Fingerprint match completes pending tasks and clears LED.",
            "LEDs mirror beds/<id>/entityLEDs from Firebase.",
        ],
        9,
    )

    note = doc.add_paragraph()
    n = note.add_run(
        "Canonical hardware pins above match arduino ide/sample (ESP32 DevKit V1). "
        "ESP32-S3 portable build uses different GPIOs — see docs/FIRMWARE_SETUP.md."
    )
    n.font.size = Pt(8)
    n.font.italic = True
    n.font.color.rgb = RGBColor(0x64, 0x74, 0x8B)

    try:
        doc.save(OUT_DOCX)
        print(f"Wrote {OUT_DOCX}")
    except PermissionError:
        doc.save(OUT_DOCX_ALT)
        print(f"Locked original — wrote {OUT_DOCX_ALT} (close Word and rename if needed)")


if __name__ == "__main__":
    build()

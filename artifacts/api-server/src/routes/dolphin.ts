import { Router } from "express";

const router = Router();

// eslint-disable-next-line @typescript-eslint/no-require-imports
const dolphin = require("../../../../dolphin-native/src/index");

/**
 * GET /api/dolphin/health
 * DolphinJS framework health + version info
 */
router.get("/dolphin/health", (req, res) => {
  res.json(dolphin.health());
});

/**
 * POST /api/dolphin/compile/html
 * Compile raw HTML to Dolphin binary (base64 encoded)
 * Body: { html: string, platform?: "NORMAL"|"NATIVE"|"EMBEDDED" }
 */
router.post("/dolphin/compile/html", (req, res) => {
  const { html, platform = "NORMAL" } = req.body as {
    html: string;
    platform?: string;
  };
  if (!html || typeof html !== "string") {
    res.status(400).json({ error: "html field is required" });
    return;
  }
  const compiler = dolphin.create({ platform });
  const result = compiler.compile(html, { platform });
  compiler.destroy();
  if (!result.success) {
    res.status(422).json({ error: result.error });
    return;
  }
  res.json({
    success: true,
    platform,
    binary: (result.buffer as Buffer).toString("base64"),
    metrics: result.metrics,
  });
});

/**
 * POST /api/dolphin/compile/schema
 * Compile a UI schema (Tailwind/MUI/Bootstrap props) to Titan binary
 * Body: { schema: object, platform?: string }
 */
router.post("/dolphin/compile/schema", (req, res) => {
  const { schema, platform = "UNIVERSAL" } = req.body as {
    schema: object;
    platform?: string;
  };
  if (!schema || typeof schema !== "object") {
    res.status(400).json({ error: "schema field is required" });
    return;
  }
  const importer = new dolphin.UniversalUIImporter();
  const result = importer.importSchema(schema, { platform });
  const binaries: Buffer[] = result.binaries as Buffer[];
  const combined = Buffer.concat(binaries.map((b: Buffer) => Buffer.from(b)));
  res.json({
    success: true,
    platform,
    binary: combined.toString("base64"),
    stringData: (result.stringData as Buffer).toString("utf8"),
    componentCount: binaries.length,
  });
});

/**
 * POST /api/dolphin/parse/html
 * Parse HTML (including Bootstrap/MUI/Tailwind classes) into a UI schema
 * Body: { html: string }
 */
router.post("/dolphin/parse/html", (req, res) => {
  const { html } = req.body as { html: string };
  if (!html || typeof html !== "string") {
    res.status(400).json({ error: "html field is required" });
    return;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const CDNStyleBridge = require("../../../../dolphin-native/src/ui/CDNStyleBridge");
  const bridge = new CDNStyleBridge();
  const result = bridge.htmlToSchema(html) as { schema?: object; error?: string };
  if (result.error) {
    res.status(422).json({ error: result.error });
    return;
  }
  res.json({ success: true, schema: result.schema });
});

/**
 * GET /api/dolphin/platforms
 * List supported compilation platforms
 */
router.get("/dolphin/platforms", (_req, res) => {
  res.json({ platforms: dolphin.platforms });
});

export default router;

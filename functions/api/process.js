export async function onRequestPost(context) {
  try {
    const apiKey = (
      context.env.GEMINI_API_KEY ||
      context.env.GEMINI_API_KEY1 ||
      context.env.GOOGLE_API_KEY ||
      ""
    ).trim();

    if (!apiKey) {
      return jsonResponse(
        { error: "مفتاح GEMINI_API_KEY غير مضاف في إعدادات Cloudflare Pages." },
        500
      );
    }

    const body = await context.request.json();
    const rawText = (body.text || "").trim();
    const mode = body.mode || "summary";
    const instructions = (body.instructions || "").trim();

    if (!rawText) {
      return jsonResponse({ error: "المحتوى النصي فارغ." }, 400);
    }

    const maxChars = 120000;
    const clippedText = rawText.length > maxChars ? rawText.slice(0, maxChars) : rawText;

    const modePrompts = {
      summary: `أنت أستاذ جامعي خبير ومساعد دراسي متميز. اشرح المادة الدراسية التالية باللغة العربية **شرحاً مفصلاً وشاملاً** يغني الطالب عن الرجوع للمصدر، مع الالتزام بما يلي:
1. تقسيم الشرح إلى محاور وعناوين رئيسية (##) وفرعية (###) واضحة ومنظمة.
2. شرح كل مفهوم أو فكرة أو قاعدة بالتفصيل وبأسلوب سلس ومفهوم مع توضيح (لماذا وكيف) وليس الاكتفاء برؤوس أقلام.
3. إدراج أمثلة توضيحية عملية لكل فكرة مهمة، مع الاحتفاظ بالمصطلحات العلمية أو الإنجليزية الأساسية بين قوسين بجانب ترجمتها العربية.
4. وضع أهم القوانين أو الاستنتاجات أو التنبيهات الامتحانية داخل اقتباسات (>) لتبرز بشكل مميز.
5. إنهاء الشرح بخلاصة مركزة لأهم النقاط التي يجب حفظها.`,
      solve: "قم بحل الأسئلة أو التمارين التالية حلاً مفصلاً خطوة بخطوة باللغة العربية مع شرح فكرة كل خطوة وتوضيح القوانين أو القواعد المستخدمة:",
      report: "اكتب تقريراً أكاديمياً مفصلاً ومنظماً باللغة العربية استناداً إلى المادة التالية (مقدمة تمهيدية، شرح تحليلي معمق للمحاور، أمثلة أو تطبيقات، وخاتمة شاملة):"
    };

    const baseInstruction = modePrompts[mode] || modePrompts.summary;
    const extra = instructions ? `\nتعليمات إضافية من المستخدم: ${instructions}` : "";
    const prompt = `${baseInstruction}${extra}\n\n--- المحتوى ---\n${clippedText}`;

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          temperature: 0.45,
          maxOutputTokens: 8192
        }
      })
    });

    const data = await geminiRes.json();

    if (!geminiRes.ok) {
      const apiMsg = data?.error?.message || "فشل الاتصال بخدمة Gemini API";
      return jsonResponse({ error: `خطأ من Gemini: ${apiMsg}` }, geminiRes.status);
    }

    const outputText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim() || "";

    if (!outputText) {
      return jsonResponse({ error: "لم يُرجع النموذج أي نص. جرّب تقليل حجم النص أو إعادة المحاولة." }, 502);
    }

    return jsonResponse({ result: outputText }, 200);
  } catch (err) {
    return jsonResponse(
      { error: `خطأ داخلي في الخادم: ${err?.message || "خطأ غير متوقع"}` },
      500
    );
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8"
    }
  });
}

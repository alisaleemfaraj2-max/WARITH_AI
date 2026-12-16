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
    const exampleScope = body.exampleScope || "both";
    const instructions = (body.instructions || "").trim();

    const file = body.file;
    if (!rawText && !file) {
      return jsonResponse({ error: "المحتوى النصي فارغ." }, 400);
    }

    const maxChars = 120000;
    const clippedText = rawText.length > maxChars ? rawText.slice(0, maxChars) : rawText;

    const scopeRule =
      exampleScope === "file_only"
        ? "التزم التزاماً تاماً بالأمثلة والمسائل والحالات الموجودة داخل النص/الملزمة المرفوعة فقط، ولا تخترع أمثلة خارجية إلا إذا كان النص خالياً تماماً من أي مثال."
        : "ابدأ أولاً باستخراج وشرح كل الأمثلة والمسائل الموجودة داخل النص/الملزمة المرفوعة بالتفصيل خطوة بخطوة، ثم أضف مثالاً توضيحياً مبسطاً لكل قاعدة أو فكرة لا يوجد عليها مثال في الملزمة.";

    const modePrompts = {
      quiz: "سوِّ اختباراً من المادة: 10 أسئلة اختيارات وصح وخطأ. ضع كل الأجوبة مع شرحها في قسم منفصل بالنهاية.",
      exam: "لخّص المادة لليلة الامتحان: أهم النقاط والقوانين، ثم أسئلة متوقعة مع أجوبتها النموذجية.",
      teacher: "أنت تساعد تدريسياً. ضع أسئلة امتحانية متنوعة ومتدرجة الصعوبة من المادة، مع الأجوبة النموذجية وتوزيع الدرجات.",
      ask: "أجب عن سؤال الطالب اعتماداً على المادة المرفقة، بشرح مبسط.",
      summary: [
        "أنت أستاذ ومعلّم خبير ومساعد دراسي متميز. اشرح المادة الدراسية التالية باللغة العربية شرحاً مفصلاً وواضحاً وكأنك تشرح لطالب يجلس أمامك وتريد أن تجعله يفهم بعمق وسلاسة دون أي اختصار مخل.",
        "التزم بالقواعد التالية:",
        "1. قسّم الشرح إلى محاور وعناوين رئيسية (##) وفرعية (###) منظمة وواضحة.",
        "2. اشرح كل مفهوم أو قاعدة أو خطوة بالتفصيل (ما الفكرة، لماذا نستخدمها، وكيف نطبقها) مع ذكر المصطلحات الإنجليزية أو العلمية الأساسية بين قوسين بجانب ترجمتها العربية.",
        "3. " + scopeRule,
        "4. عند شرح أي مثال أو مسألة، فكك الحل خطوة بخطوة ووضّح سبب كل خطوة وكيف وصلنا للناتج النهائي.",
        "5. ضع أهم القوانين والملاحظات والتنبيهات الامتحانية داخل اقتباسات (>) لتبرز بوضوح.",
        "6. اختم الشرح بخلاصة عملية مركزة لأهم النقاط التي يجب مراجعتها قبل الامتحان."
      ].join("\n"),

      examples: [
        "أنت أستاذ خبير في تبسيط المسائل والأمثلة الدراسية. استخرج جميع الأمثلة والتمارين والحالات التطبيقية الموجودة في المادة التالية، واشرح كل مثال بالتفصيل خطوة بخطوة باللغة العربية:",
        "1. ضع عنواناً فرعياً (###) لكل مثال مع نص المثال الأصلي كما ورد في الملزمة.",
        "2. اكتب (فكرة المثال والقاعدة المستخدمة) قبل البدء بالحل.",
        "3. اشرح خطوات الحل بالتسلسل وبأسلوب سلس يوضح (لماذا قمنا بهذه الخطوة وكيف حسبناها) حتى النتيجة النهائية.",
        "4. أضف تنبيهاً داخل اقتباس (>) لأكثر خطأ شائع قد يقع فيه الطالب في هذا النوع من الأمثلة."
      ].join("\n"),

      solve: [
        "أنت أستاذ يشرح للطالب كيف يفكر ويحل الأسئلة خطوة بخطوة بوضوح وبساطة. قم بحل الأسئلة أو التمارين التالية حلاً تفصيلياً باللغة العربية:",
        "1. اكتب نص كل سؤال بوضوح تحت عنوان فرعي (###).",
        "2. اذكر القاعدة أو القانون المستخدم قبل الحل داخل اقتباس (>).",
        "3. اشرح الحل خطوة بخطوة مع توضيح سبب كل خطوة وصولاً إلى الإجابة النهائية."
      ].join("\n"),

      report: [
        "اكتب تقريراً أكاديمياً متكاملاً ومفصلاً باللغة العربية استناداً إلى المادة التالية:",
        "1. مقدمة تمهيدية واضحة توضح موضوع التقرير وأهميته.",
        "2. محاور رئيسية (##) وفرعية (###) تشرح الموضوع بعمق وتنظيم.",
        "3. " + scopeRule,
        "4. خاتمة مركزة تلخص أبرز النتائج والاستنتاجات."
      ].join("\n")
    };

    const baseInstruction = modePrompts[mode] || modePrompts.summary;
    const extra = instructions ? "\nتعليمات إضافية من المستخدم: " + instructions : "";
    const prompt = baseInstruction + extra + "\nاكتب كل معادلة بصيغة LaTeX بين $ أو $$. في الرياضيات التزم بطريقة الملزمة، واحسب بالكود وتحقق من الناتج، ولا تخمّن رقماً غير واضح بل نبّه الطالب." +
      "\n\n--- المحتوى ---\n" + clippedText;
    const parts = [{ text: prompt }];
    if (file) parts.unshift({ inline_data: { mime_type: file.type, data: file.data } });

    const modelsToTry = [
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite"
    ];

    let outputText = "";
    let lastError = "";
    let lastStatus = 502;

    for (const modelName of modelsToTry) {
      const geminiUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + modelName + ":generateContent?key=" + encodeURIComponent(apiKey);

      const geminiRes = await fetch(geminiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts
            }
          ],
          generationConfig: {
            maxOutputTokens: 16384
          },
          tools: [{ code_execution: {} }]
        })
      });

      const data = await geminiRes.json();

      if (!geminiRes.ok) {
        const apiMsg = data?.error?.message || "فشل الاتصال بخدمة Gemini API";
        lastError = "خطأ من Gemini (" + modelName + "): " + apiMsg;
        lastStatus = geminiRes.status;

        const isTemporaryLoad =
          geminiRes.status === 503 ||
          geminiRes.status === 429 ||
          /high demand|overloaded|try again|unavailable/i.test(apiMsg);

        if (isTemporaryLoad) {
          continue;
        }
        return jsonResponse({ error: lastError }, lastStatus);
      }

      outputText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim() || "";

      if (outputText) {
        break;
      } else {
        lastError = "لم يُرجع النموذج (" + modelName + ") أي نص.";
      }
    }

    if (!outputText) {
      return jsonResponse(
        { error: lastError || "لم يُرجع النموذج أي نص. جرّب تقليل حجم النص أو إعادة المحاولة." },
        lastStatus
      );
    }

    return jsonResponse({ result: outputText }, 200);
  } catch (err) {
    return jsonResponse(
      { error: "خطأ داخلي في الخادم: " + (err?.message || "خطأ غير متوقع") },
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

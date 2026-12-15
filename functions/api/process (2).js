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
      summary: `أنت أستاذ ومعلّم خبير ومساعد دراسي متميز، اشرح وكأنك تشرح لطالب يجلس أمامك وتريد أن تجعله يفهم من أول مرة بوضوح ودفء وسلاسة. اشرح المادة الدراسية التالية باللغة العربية **شرحاً مفصلاً وعملياً** مع الالتزام بما يلي:
1. تقسيم الشرح إلى محاور وعناوين رئيسية (##) وفرعية (###) واضحة ومرتبة.
2. شرح كل فكرة أو مفهوم أو قانون أو خطوة بالتفصيل وبأسلوب طبيعي ومفهوم (لماذا نستخدمه، وكيف يعمل، ومتى ننتبه له) دون اختصار مخل أو جفاف أكاديمي.
3. إدراج أمثلة توضيحية عملية وحياتية أو دراسية واضحة وملموسة لكل فكرة مهمة لترسيخ الفهم، مع ذكر المصطلح الإنجليزي أو العلمي بين قوسين بجانب الترجمة العربية عند الحاجة.
4. وضع أهم القواعد أو الملاحظات أو التنبيهات الامتحانية داخل اقتباسات (>) لتبرز بوضوح.
5. إنهاء الشرح بخلاصة عملية مركزة لأهم النقاط التي يجب التركيز عليها قبل الامتحان.`,
      solve: `أنت أستاذ يشرح للطالب كيف يفكر ويحل السؤال خطوة بخطوة بوضوح وبساطة. قم بحل الأسئلة أو التمارين التالية حلاً تفصيلياً خطوة بخطوة باللغة العربية مع شرح سبب كل خطوة، وذكر مثال توضيحي مبسط أو قاعدة مشابهة إذا ساعد ذلك على الفهم:`,
      report: `اكتب تقريراً منظماً ومفصلاً وواضح الأسلوب باللغة العربية استناداً إلى المادة التالية، مع مقدمة واضحة، وشرح تفصيلي للمحاور، وأمثلة أو تطبيقات عملية، وخاتمة مركزة:`
    };

    const baseInstruction = modePrompts[mode] || modePrompts.summary;
    const extra = instructions ? `\nتعليمات إضافية من المستخدم: ${instructions}` : "";
    const prompt = `${baseInstruction}${extra}\n\n--- المحتوى ---\n${clippedText}`;

    const modelsToTry = [
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash"
    ];

    let outputText = "";
    let lastError = "";
    let lastStatus = 502;

    for (const modelName of modelsToTry) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`;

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
            temperature: 0.55,
            maxOutputTokens: 8192
          }
        })
      });

      const data = await geminiRes.json();

      if (!geminiRes.ok) {
        const apiMsg = data?.error?.message || "فشل الاتصال بخدمة Gemini API";
        lastError = `خطأ من Gemini (${modelName}): ${apiMsg}`;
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
        lastError = `لم يُرجع النموذج (${modelName}) أي نص.`;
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

// 获取关键元素（沿用前端课）
const chatForm = document.getElementById("chat-form");
const msgInput = document.getElementById("msg-input");
const chatBox = document.getElementById("chat-box");
const sendBtn = document.getElementById("send-btn");
const stopBtn = document.getElementById("stop-btn");
const clearBtn = document.getElementById("clear-btn");

 // 保留给打字机/停止使用
let typingTimer = null;
let currentController = null;
// 系统提示消息封装成函数
function appendSystemMessage(text, isError = false) {
    const p = document.createElement("p");
    p.className = isError ? "sys-msg error" : "sys-msg";
    p.textContent = text;
    chatBox.appendChild(p);
    chatBox.scrollTop = chatBox.scrollHeight;
}

// 创建 AI 消息骨架（沿用前端课，注意头像路径）
function createAiMessage() {
    const aiMsg = document.createElement("div");
    aiMsg.className = "ai-msg";

    const avatar = document.createElement("img");
    avatar.className = "avatar";
    avatar.src = "/static/img/doubao.png"; // ⚠️ Flask static 路径
    avatar.alt = "AI 客服头像";

    const bubble = document.createElement("div");
    bubble.className = "bubble";

    const title = document.createElement("h3");
    title.textContent = "AI 客服";

    const content = document.createElement("p");

    const time = document.createElement("span");
    time.className = "time";
    time.textContent = "刚刚";

    bubble.appendChild(title);
    bubble.appendChild(content);
    bubble.appendChild(time);
    aiMsg.appendChild(avatar);
    aiMsg.appendChild(bubble);

    chatBox.appendChild(aiMsg);
    chatBox.scrollTop = chatBox.scrollHeight;

    return content; // 返回正文 p
}

async function readSSE(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");

  let buffer = "";
  let aiContentEl = null;

  while (true) {
    const { value, done } = await reader.read();

    if (done) {
      buffer += decoder.decode();
    } else {
      buffer += decoder.decode(value, { stream: true });
    }

    const lines = buffer.split(/\r?\n/);   //   "a b c".split() =>  [a,b,c]
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;

      //去掉 data: 前缀 slice(5) 像 python里的切片 line[5:]
      const dataStr = line.slice(5).trim();   //得到一个完整的 {"content":"内容"}

      // [DONE] 不是 JSON，先拦掉
      if (dataStr === "[DONE]") return;

      const data = JSON.parse(dataStr);

      if (data.content) {
        // 第一次收到内容才创建 AI 气泡
        if (!aiContentEl) {
          aiContentEl = createAiMessage();  // aiContenE1 = p 元素
        }

        // 逐块追加，实现打字机
        aiContentEl.textContent += data.content;
        chatBox.scrollTop = chatBox.scrollHeight;
      }
    }

    if (done) break;
  }
}

// 表单提交：调用 Flask /api/chat
chatForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    if (currentController) {
      currentController.abort();
      currentController = null;
    }
    const myController = new AbortController();
    currentController = myController;
    // 生成中防重复提交
    if (sendBtn.disabled) return;

    const text = msgInput.value.trim();
    if (!text) {
        msgInput.focus();
        return;
    }

    // 1. 追加用户气泡
    const userMsg = document.createElement("p");
    userMsg.className = "user-msg";
    userMsg.textContent = "我：" + text;
    chatBox.appendChild(userMsg);

    msgInput.value = "";
    msgInput.focus();
    chatBox.scrollTop = chatBox.scrollHeight;

    // 2. 生成中 UI
    sendBtn.disabled = true;
    sendBtn.textContent = "生成中...";
    clearBtn.disabled = true;
    stopBtn.disabled = false; // 第9节再接 AbortController

    try {
        // 3. 调用流式接口（POST JSON）
        const response = await fetch("/api/chat/stream", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ question: text }),
            signal: myController.signal
        });

        // 4. 非 2xx 是普通 JSON 错误，不能当 SSE 读
        if (!response.ok) {
            let errMsg = "请求失败，状态码：" + response.status;
            try {
                const errData = await response.json();
                if (errData && errData.msg) errMsg = errData.msg;
            } catch (e) {}
            appendSystemMessage("❌ " + errMsg, true);
            return;
        }

        if (!response.body) {
            appendSystemMessage("❌ 当前浏览器不支持 ReadableStream。", true);
            return;
        }

        // 5. 读取 SSE 并逐字追加
        await readSSE(response);

    } catch (error) {
        if (error.name === "AbortError") {
           appendSystemMessage("⏹ 已停止生成");
           return;
        }
        appendSystemMessage("❌ 网络异常：" + error.message, true);
    } finally {
        // 6. 无论成功失败都恢复按钮
        sendBtn.disabled = false;
        sendBtn.textContent = "发送";
        clearBtn.disabled = false;
        stopBtn.disabled = true;
        msgInput.focus();
    }
});

msgInput.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
        event.preventDefault();      // 阻止换行
        chatForm.requestSubmit();    // 走 submit 事件，复用现有校验和 sendBtn.disabled 防重
    }
});

// 停止：先停掉本地打字机（请求中断第7/9节流式阶段再讲 AbortController）
stopBtn.addEventListener("click", function () {
      if (currentController) {
    currentController.abort(); // 踩刹车
  }
});

// 清空
clearBtn.addEventListener("click", function () {
    if (typingTimer !== null) {
        clearInterval(typingTimer);
        typingTimer = null;
    }
    if (currentController) {
        currentController.abort();
        currentController = null;
    }
    chatBox.textContent = "";
    appendSystemMessage("你好！我是 AI 客服，请问有什么可以帮你？");
    sendBtn.disabled = false;
    sendBtn.textContent = "发送";
    msgInput.value = "";
    msgInput.focus();
});
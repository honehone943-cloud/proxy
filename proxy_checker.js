const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const { HttpsProxyAgent } = require('https-proxy-agent');
const { SocksProxyAgent } = require('socks-proxy-agent');
const fs = require('fs');

const token = '8750146396:AAG1_Ao8XdODklGJvCRgw9NlQP8jcDcAXvU';
const bot = new TelegramBot(token, { polling: true });

const checkTargets = [
    'https://m.facebook.com',
    'https://api.ipify.org?format=json',
    'http://httpbin.org/ip'
];

const customHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36'
};

async function validate(protocol, ipPort) {
    let agent;
    const targetUrl = checkTargets[Math.floor(Math.random() * checkTargets.length)];
    
    if (protocol === 'http') agent = new HttpsProxyAgent(`http://${ipPort}`);
    if (protocol === 'socks4') agent = new SocksProxyAgent(`socks4://${ipPort}`);
    if (protocol === 'socks5') agent = new SocksProxyAgent(`socks5://${ipPort}`);

    try {
        const res = await axios.get(targetUrl, {
            httpAgent: agent,
            httpsAgent: agent,
            headers: customHeaders,
            timeout: 4000 
        });
        return res.status === 200;
    } catch (e) {
        return false;
    }
}

async function checkAllProtocols(ipPort) {
    const protocols = ['http', 'socks4', 'socks5'];
    const results = await Promise.all(protocols.map(proto => validate(proto, ipPort)));
    return results.includes(true) ? ipPort : null;
}

bot.on('message', async (msg) => {
    const chatId = msg.chat.id;

    if (msg.text === '/start') {
        return bot.sendMessage(chatId, "🤖 **Professional Multi-Protocol Checker**\n\nProgress indicator ပါဝင်သော version ဖြစ်ပါသည်။ စစ်ဆေးလိုသော `.txt` file ကို ပို့ပေးပါ။");
    }

    if (msg.document) {
        // ပထမဆုံး Progress message တစ်ခု ပို့ထားမယ်
        const statusMsg = await bot.sendMessage(chatId, "⏳ စတင်စစ်ဆေးနေပါပြီ... [0%]");

        try {
            const fileStream = await bot.getFileStream(msg.document.file_id);
            let fileData = '';
            for await (const chunk of fileStream) { fileData += chunk; }

            let rawList = fileData.split(/\r?\n/)
                .map(p => p.replace('http://', '').replace('socks4://', '').replace('socks5://', '').trim())
                .filter(p => p.includes(':'));
            
            const proxyList = [...new Set(rawList)];
            const total = proxyList.length;

            if (total === 0) return bot.editMessageText("❌ File ထဲတွင် Proxy မတွေ့ပါ။", { chat_id: chatId, message_id: statusMsg.message_id });

            let activeProxies = [];
            const batchSize = 50; // Telegram message edit limit မမိအောင် batch ကို ၃၀ လောက်ထားတာ အကောင်းဆုံးပါ

            for (let i = 0; i < total; i += batchSize) {
                const batch = proxyList.slice(i, i + batchSize);
                const results = await Promise.all(batch.map(ip => checkAllProtocols(ip)));
                activeProxies = activeProxies.concat(results.filter(res => res !== null));

                // Progress ကို Update လုပ်မယ်
                const currentCount = Math.min(i + batchSize, total);
                const progressText = `⚙️ စစ်ဆေးနေဆဲ... \n\n📊 Status: [${currentCount}/${total}]\n✅ Active: ${activeProxies.length}`;
                
                // Message ကို edit လုပ်ပြီး progress ပြမယ်
                try {
                    await bot.editMessageText(progressText, { 
                        chat_id: chatId, 
                        message_id: statusMsg.message_id 
                    });
                } catch (editError) {
                    // Telegram က ခဏခဏ edit ရင် error ပြတတ်လို့ error ဖမ်းထားတာပါ
                }
            }

            if (activeProxies.length > 0) {
                const fileName = `active_proxies.txt`;
                fs.writeFileSync(fileName, activeProxies.join('\n'));

                await bot.sendDocument(chatId, fileName, { 
                    caption: `✅ စစ်ဆေးပြီးပါပြီ။\n\nစုစုပေါင်း: ${total}\nအလုပ်လုပ်သည်: ${activeProxies.length}` 
                });
                
                // နောက်ဆုံးမှာ status message ကို ဖျက်လိုက်မယ် သို့မဟုတ် အောင်မြင်ကြောင်း ပြောင်းမယ်
                bot.editMessageText("🏁 Check လုပ်ငန်းစဉ် ပြီးဆုံးပါပြီ။", { chat_id: chatId, message_id: statusMsg.message_id });
                fs.unlinkSync(fileName);
            } else {
                bot.editMessageText("❌ အလုပ်လုပ်သော Proxy တစ်ခုမှ မတွေ့ပါ။", { chat_id: chatId, message_id: statusMsg.message_id });
            }
        } catch (err) {
            bot.sendMessage(chatId, "⚠️ Error: " + err.message);
        }
    }
});

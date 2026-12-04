window.SITE_CONFIG = {
  brandName: "TechSmartFix AI",
  domain: "techsmartfix-it.org",

  // 1. ตั้งค่ารูปภาพ (นำไฟล์ไปวางในโฟลเดอร์ assets/ หรือใส่ URL รูปภาพตรงนี้ได้เลย)
  images: {
    hero: "./assets/hero.svg",          // สัดส่วน 16:9
    ragArch: "./assets/rag-arch.svg",   // สัดส่วน 4:3
    growth: "./assets/growth.webp"      // สัดส่วน 16:9
  },

  // 2. ตั้งค่า API ระบบหลังบ้าน (Render) สำหรับกล่อง Demo Chat
  api: {
    baseOrigin: "https://techsmartfix-ai-landing.onrender.com",
    liveEndpoint: "https://techsmartfix-ai-landing.onrender.com/health/live",
    healthEndpoint: "https://techsmartfix-ai-landing.onrender.com/health/ready",
    chatEndpoint: "https://techsmartfix-ai-landing.onrender.com/api/demo-chat",
    metricsEndpoint: "https://techsmartfix-ai-landing.onrender.com/api/metrics"
  },

  // 3. ตั้งค่าอีเมลสำหรับรับส่งข้อมูลอัปเดต (รองรับทั้งกดส่งเมลและ Cloudflare Email Routing)
  updateEmail: "update@techsmartfix-it.org",
  contactEmail: "contact@techsmartfix-it.org"
};

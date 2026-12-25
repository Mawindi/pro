# SUDLOR AI Story Studio v1.0

เว็บแอปสำหรับวางแผนผลิตละครสั้นแนวตั้ง ตั้งแต่พล็อต ตัวละคร บท/ฉาก ไปจนถึง Image Prompt, Video Prompt, QC และส่งออก Production Bible

## โหมดใช้งาน

### A) เปิดใช้ทันที (Local template mode)
1. เปิดไฟล์ `index.html` ด้วย Chrome, Edge หรือ Firefox รุ่นปัจจุบัน
2. ข้อมูลจะถูกบันทึกใน Local Storage ของเบราว์เซอร์นั้น
3. สร้างโครงฉากจากแม่แบบ, ประกอบ Prompt, ตรวจ QC และส่งออก JSON/MD/TXT ได้

การเปิด HTML โดยตรงไม่มีการเรียกโมเดล AI จริง ปุ่มที่เรียก AI ต้องใช้โหมด B

### B) เปิด AI generation ผ่านเซิร์ฟเวอร์ในเครื่อง
ต้องติดตั้ง Node.js 20 ขึ้นไป และมี OpenAI API key ที่มีสิทธิ์เรียกโมเดล (ค่าใช้ API คิดแยกจากสมาชิก ChatGPT)

Windows PowerShell:

```powershell
$env:OPENAI_API_KEY="YOUR_API_KEY_HERE"
$env:OPENAI_MODEL="gpt-5.5"
npm start
```

macOS / Linux:

```bash
export OPENAI_API_KEY="YOUR_API_KEY_HERE"
export OPENAI_MODEL="gpt-5.5"
npm start
```

แล้วเปิด `http://localhost:4173` ในเบราว์เซอร์ หากโมเดลที่ตั้งไว้ไม่พร้อมใช้งานในบัญชี API ให้เปลี่ยน `OPENAI_MODEL` เป็นโมเดลที่บัญชีของคุณรองรับและ restart server

**ความปลอดภัย:** อย่าใส่ API key ใน HTML/JavaScript, อย่าแชร์ key และอย่าเปิด server นี้ต่อสาธารณะบนอินเทอร์เน็ตโดยไม่มีระบบยืนยันตัวตน/จำกัดการใช้งาน `server.js` ตั้งค่าให้ bind กับ `127.0.0.1` โดยปริยายเพื่อใช้ในเครื่องเดียว

## คุณสมบัติ

- Workflow: Overview → Story → Character Bible → Script/Scenes → Image/Video Prompts → QC/Export → AI Settings
- Local storage; import/export project JSON
- Export Production Bible Markdown และ prompt pack text
- Scene breakdown ต่อ EP/SC พร้อม dialogue, action, camera, emotion และ continuity notes
- Prompt templates ล็อกตัวตนตัวละครและการเคลื่อนไหวในวิดีโอ
- QC checks สำหรับข้อมูลหลัก, จำนวนฉาก, บทพูด, prompts, continuity และบทพูดที่ยาวเกินเกณฑ์เบื้องต้น
- Optional AI calls ผ่าน server-side Responses API โดยไม่ส่ง API key ไป browser

## ข้อจำกัดที่ทราบ

- QC เป็นการตรวจรายการและความครบถ้วนเชิงโครงสร้าง ไม่ใช่การรับรองว่าบทดีหรือปราศจากข้อผิดพลาดทั้งหมด
- โปรแกรมไม่สร้างภาพ/วิดีโอโดยตรง; Prompt ต้องนำไปใช้ใน Google Flow หรือเครื่องมือที่เลือก
- การบันทึกแบบ Local Storage ผูกกับ browser/profile เดียว ควร Export JSON เพื่อสำรอง
- AI output ต้องอ่านตรวจแก้ก่อนผลิตจริง; ค่าใช้ API ขึ้นกับโมเดลและปริมาณงาน

## Automated smoke tests

ต้องใช้ Node.js 20 ขึ้นไป โดยไม่ต้องติดตั้ง dependency เพิ่ม:

```bash
npm test
```

ชุดทดสอบจะตรวจ syntax ของ inline JavaScript, จำลอง workflow สำคัญและ Local Storage, ทดสอบการสร้างตัวอย่าง/Prompt, ทดสอบการ normalize ข้อมูลนำเข้าที่ไม่สมบูรณ์ และทดสอบ HTTP/API เบื้องต้นของ server ทั้งนี้ไม่ใช่การรับรองว่าไม่มีข้อผิดพลาดในทุก browser, โมเดล AI หรือเนื้อหาที่ผู้ใช้ป้อน

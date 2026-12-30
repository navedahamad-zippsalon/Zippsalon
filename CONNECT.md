# Website se kya-kya connect karna hai

Account aapko banane hain, kyunki unmein aapka email, phone aur payment lagta hai. Password ya secret key chat mein mat bhejiye. Unhe seedha hosting ke **Variables** page mein daaliye.

## Zaroori: inke bina site live nahi hogi

| # | Kya connect karna hai | Kis kaam ke liye | Kahan se lein | Kahan daalna hai |
| --- | --- | --- | --- | --- |
| 1 | **Domain** | Website ka address | GoDaddy, Hostinger, Namecheap | Hosting ki domain settings, aur `SITE_URL=https://aapkadomain.com` |
| 2 | **Hosting** | Site 24 ghante chalane ke liye | Railway (Pro plan) | Neeche "Railway par steps" dekhiye |
| 3 | **PostgreSQL database** | Leads, applications, content | Railway ke andar hi | `DATABASE_URL` |
| 4 | **File storage** | Resumes aur images | Cloudflare R2 ya AWS S3 (private bucket) | `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| 5 | **Email (SMTP)** | Naye lead aur application ki email | Google Workspace, Zoho Mail ya koi SMTP service | `SMTP_URL`, `MAIL_FROM` |
| 6 | **Secret aur pehla admin** | Login aur security | Khud banaiye, naya aur lamba | `APP_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` |

Kaise likhna hai:

- `SMTP_URL` ka format: `smtps://USER:PASSWORD@smtp.example.com:465`. Username mein `@` ho to uski jagah `%40` likhiye.
- Cloudflare R2 ke liye `S3_REGION=auto` aur `S3_ENDPOINT=https://ACCOUNT_ID.r2.cloudflarestorage.com`.
- `APP_SECRET` kam se kam 32 random characters ka ho, aur live hone ke baad mat badaliye.

### Railway hi kyun

- Resume 5 MB tak allowed hai. Vercel par ek request ki default limit 4.5 MB hai, isliye bade resume wahan fail ho sakte hain.
- Database, roz ka cleanup job aur backup ek hi jagah mil jaate hain.
- Railway par SMTP email sirf **Pro plan ya usse upar** chalta hai. Chhote plan par emails nahi jayenge.

### Railway par steps

1. Code ko ek **private** GitHub repository mein daaliye. `.env.local`, `.data` aur `storage` kabhi upload mat kijiye.
2. Railway mein naya project banaiye, repository chuniye aur PostgreSQL add kijiye.
3. Variables mein upar ki saari values daaliye. Database ke liye `DATABASE_URL=${{Postgres.DATABASE_URL}}`.
4. Build command `npm run build`, pre-deploy command `npm run setup`, start command `npm start`. Public port 3100 rakhiye.
5. Domain jodiye aur Railway jo DNS record de, use domain company ke DNS page mein daaliye.
6. Usi repository se ek doosri service banaiye: start command `npm run retention`, cron schedule `30 20 * * *` (India mein raat 2 baje). Variables wahi rakhiye.
7. PostgreSQL ke Backups tab mein daily backup on kijiye.

Yeh setup is computer par test nahi hua hai. Pehli baar live karte waqt ek test form, ek resume aur ek email check karna zaroori hai.

## Google: SEO ke liye

Website ke andar ka SEO ho chuka hai. Google ke yeh accounts sirf aapke login se ban sakte hain, aur domain live hone ke baad.

| # | Kya | Kya karna hai | Kahan daalna hai |
| --- | --- | --- | --- |
| 7 | **Google Search Console** | "URL prefix" mein apna domain daaliye, "HTML tag" chuniye aur sirf `content="..."` wala code copy kijiye. Verify ke baad `sitemap.xml` submit kijiye. | Admin, Settings, Search Console verification code |
| 8 | **Google Analytics 4** | Property banaiye aur `G-` se shuru hone wali ID lijiye. | Admin, Settings, Google Analytics 4 ID |
| 9 | **Google Business Profile** | Noida office add karke verify kijiye. Naam, address aur phone wahi rakhiye jo website par hai. | Website mein kuch nahi daalna |

Analytics visitor ke cookie accept karne ke baad hi chalta hai. Google Tag Manager optional hai. Agar GA4 Tag Manager ke andar lagaya hai, to GA4 ID alag se mat daaliye.

## Contact aur social: admin settings mein bhariye

- [ ] Public email aur phone
- [ ] WhatsApp number (sirf digits, jaise `919876543210`)
- [ ] Privacy contact (naam ya role, aur email)
- [ ] LinkedIn, Instagram, Facebook, YouTube, X ke links
- [ ] Notification emails: sales, partners, HR aur privacy ke liye alag-alag

## Optional

| Kya | Kab chahiye | Kahan daalna hai |
| --- | --- | --- |
| **Cloudflare Turnstile** | Agar forms par spam aane lage | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |
| **UptimeRobot** jaisa monitor | Site band ho to turant pata chale | Monitor mein `https://aapkadomain.com/api/health` |
| **Error alert webhook** | Server error ki khabar ke liye | `ERROR_WEBHOOK_URL` |

## Kaam ka order

1. Brand name Velora Nexus rakha gaya hai. README mein "Still to confirm before launch" dekhiye.
2. Domain, hosting, database, storage aur email connect kijiye.
3. Admin settings bhariye, aur legal pages lawyer se check karwaiye.
4. Site live kijiye aur har form ek baar test kijiye.
5. Search Console, Analytics aur Business Profile jodiye.

// index.js
const axios = require("axios");
const cheerio = require("cheerio");
const fs = require("fs");
const path = require("path");
const express = require("express");

// 🔹 دالة تأخير
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// 🔹 الكلمات المفتاحية للفلترة
const keywords = ["الأهلي", "الزمالك", "بيراميدز"];

// 🔹 الموقع: اليوم السابع
const site = {
  name: "اليوم السابع",
  url: "https://www.youm7.com/Tags/Index?id=23065&tag=%D8%A7%D9%84%D8%A3%D9%87%D9%84%D9%8A",
  selector: "h3 a",
  processLink: href => href.startsWith("http") ? href : "https://www.youm7.com" + href,
  logo: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTvmg4Qwd1yQgwVNjNuuvjHzPoH-Gm_j9RN1g&s",
};

// 🔹 ملف JSON محلي
const newsFilePath = path.resolve("./ahlyNews.json");

// 🔹 دالة لحفظ الأخبار في JSON
const saveNewsToJson = async (newsItem) => {
  try {
    let existingNews = [];
    if (fs.existsSync(newsFilePath)) {
      const rawData = fs.readFileSync(newsFilePath, "utf-8");
      existingNews = JSON.parse(rawData);
    }

    // منع التكرار حسب العنوان
    const isDuplicate = existingNews.some(item => item.title === newsItem.title);
    if (!isDuplicate) {
      existingNews.push(newsItem);
    }

    fs.writeFileSync(newsFilePath, JSON.stringify(existingNews, null, 2), "utf-8");
    console.log("✅ تم تحديث ملف JSON:", newsItem.title);
  } catch (err) {
    console.error("❌ خطأ في حفظ JSON:", err.message);
  }
};

// 🔹 Scraper لموقع اليوم السابع
const scrapeSite = async () => {
  try {
    const { data } = await axios.get(site.url);
    const $ = cheerio.load(data);
    const articleLinks = [];

    $(site.selector).each((i, el) => {
      if (i >= 50) return false; // آخر 50 خبر فقط
      const title = $(el).text().trim();
      const href = $(el).attr("href");
      const link = site.processLink(href);

      if (href) articleLinks.push({ title, link });
    });

    for (let item of articleLinks) {
      try {
        const { data: articleData } = await axios.get(item.link);
        const $$ = cheerio.load(articleData);

        const image = $$("meta[property='og:image']").attr("content") || "";

        // 🔹 محتوى المقال
        let content = "";
        $$('article p').each((i, el) => {
          content += $$(el).text().trim() + "\n";
        });

        let fullContent = content.trim();
        let partLength = Math.floor(fullContent.length * 0.3);
        let shortContent = fullContent.substring(0, partLength);

        const dateStr =
          $$("meta[property='article:published_time']").attr("content") ||
          $$("time").attr("datetime") ||
          "";
        const date = dateStr ? new Date(dateStr) : new Date();

        const newsItem = {
          title: item.title,
          link: item.link,
          image,
          date,
          content: shortContent,
          source: site.name,
          sourceLogo: site.logo,
        };

        const matchesKeyword = keywords.some(word =>
          newsItem.title.includes(word) || newsItem.content.includes(word)
        );

        if (!matchesKeyword) continue;

        await saveNewsToJson(newsItem);
        await delay(60 * 1000); // دقيقة بين كل خبر
      } catch (err) {
        console.error(`❌ فشل في جلب تفاصيل:`, item.link, err.message);
      }
    }
  } catch (error) {
    console.error(`Error scraping site ${site.name}:`, error.message);
  }
};

// 🔹 Express server لإرجاع JSON
const app = express();
const PORT = 3000;

app.get("/ahly-news", (req, res) => {
  if (!fs.existsSync(newsFilePath)) {
    return res.status(404).json({ error: "No news found" });
  }
  const rawData = fs.readFileSync(newsFilePath, "utf-8");
  const news = JSON.parse(rawData);
  res.json(news);
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}/ahly-news`);
});

// 🔹 تشغيل Scraper أول مرة
scrapeSite();

// 🔹 تشغيل كل ربع ساعة
setInterval(scrapeSite, 15 * 60 * 1000);

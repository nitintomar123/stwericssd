import { GoogleGenAI } from "@google/genai/web";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function extractInventoryItems(imageDatas: string[], category: string) {
  const prompt = `
    You are an expert at extracting data from medical inventory lists (screenshots of Excel files).
    Extract all items from the provided images for the category: "${category}".
    For each item, extract:
    - name (the name of the instrument/item)
    - cat_no (the catalog number if available, otherwise null)
    - quantity (the quantity, default to 1 if not specified)
    
    Return the data as a JSON array of objects with keys "name", "cat_no", and "quantity".
    Do not include any other text in your response, only the JSON array.
    If multiple images are provided, combine all items into a single array.
  `;

  const imageParts = imageDatas.map(data => ({
    inlineData: {
      data: data.split(",")[1],
      mimeType: "image/jpeg"
    }
  }));

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: { parts: [
      { text: prompt },
      ...imageParts
    ]}
  });

  const text = response.text || "";
  
  try {
    const jsonMatch = text.match(/\[.*\]/s);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return JSON.parse(text);
  } catch (error) {
    console.error("Failed to parse AI response:", text);
    throw new Error("Failed to extract items from images. Please ensure the images are clear.");
  }
}

export async function extractInventorySets(imageDatas: string[]) {
  const prompt = `
    You are an expert at extracting data from medical inventory lists (screenshots of Excel files).
    Extract all instrument sets from the provided images.
    For each set, extract:
    - set_name (the name of the set)
    - items (a JSON array of items inside this set, if listed. Each item should have "item_name", "cat_no", and "quantity")
    
    Return the data as a JSON array of objects with keys "set_name" and "items".
    If items are not listed for a set, return an empty array for "items".
    Do not include any other text in your response, only the JSON array.
    If multiple images are provided, combine all sets into a single array.
  `;

  const imageParts = imageDatas.map(data => ({
    inlineData: {
      data: data.split(",")[1],
      mimeType: "image/jpeg"
    }
  }));

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: { parts: [
      { text: prompt },
      ...imageParts
    ]}
  });

  const text = response.text || "";
  
  try {
    const jsonMatch = text.match(/\[.*\]/s);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return JSON.parse(text);
  } catch (error) {
    console.error("Failed to parse AI response:", text);
    throw new Error("Failed to extract sets from images. Please ensure the images are clear.");
  }
}

export async function extractSetItems(imageDatas: string[]) {
  const prompt = `
    You are an expert at extracting data from medical instrument set checklists (screenshots of Excel files).
    Extract all items from the provided images.
    For each item, extract:
    - item_name (the name of the instrument)
    - cat_no (the catalog number if available, otherwise null)
    - quantity (the quantity, default to 1 if not specified)
    
    Return the data as a JSON array of objects with keys "item_name", "cat_no", and "quantity".
    Do not include any other text in your response, only the JSON array.
  `;

  const imageParts = imageDatas.map(data => ({
    inlineData: {
      data: data.split(",")[1],
      mimeType: "image/jpeg"
    }
  }));

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: { parts: [
      { text: prompt },
      ...imageParts
    ]}
  });

  const text = response.text || "";
  
  try {
    const jsonMatch = text.match(/\[.*\]/s);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
    return JSON.parse(text);
  } catch (error) {
    console.error("Failed to parse AI response:", text);
    throw new Error("Failed to extract set items from images. Please ensure the images are clear.");
  }
}

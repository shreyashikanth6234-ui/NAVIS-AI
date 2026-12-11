
import re
from datetime import datetime

# English patterns use regular expressions.
# Hindi and Bengali phrases use direct text matching.
PATTERNS = {
    "greeting": [
        r"\b(hello|hi|hey|good morning|good evening)\b",
        "नमस्ते", "नमस्कार", "हैलो",
        "হ্যালো", "নমস্কার", "সুপ্রভাত",
    ],
    "help": [
        r"\b(help|what can you do|commands)\b",
        "मदद", "क्या कर सकते हो", "क्या कर सकती हो",
        "সাহায্য", "কি করতে পারো",
    ],
    "location": [
        r"\b(where am i|current location|my location|location please)\b",
        "मैं कहाँ हूँ", "मेरी लोकेशन", "मेरा स्थान",
        "আমি কোথায় আছি", "আমার অবস্থান", "আমার লোকেশন",
    ],
    "navigate": [
        r"\b(navigate|take me|directions|route|go to|find route)\b",
        "रास्ता बताओ", "रास्ता दिखाओ", "मुझे ले चलो",
        "দিকনির্দেশ", "রাস্তা দেখাও", "আমাকে নিয়ে চলো",
    ],
    "stop_navigation": [
        r"\b(stop navigation|cancel route|end navigation)\b",
        "नेविगेशन बंद", "रास्ता बंद करो",
        "নেভিগেশন বন্ধ", "রাস্তা বন্ধ করো",
    ],
    "device_status": [
        r"\b(device status|is my device connected|battery|device connected)\b",
        "डिवाइस की स्थिति", "डिवाइस जुड़ा है",
        "ডিভাইসের অবস্থা", "ডিভাইস সংযুক্ত",
    ],
    "time": [
        r"\b(what time|time now|current time)\b",
        "कितने बजे", "अभी समय क्या है",
        "এখন কয়টা বাজে", "সময় কত",
    ],
    "sos": [
        r"\b(sos|emergency|call for help|send help)\b",
        "आपातकाल", "मदद भेजो", "एसओएस",
        "জরুরি অবস্থা", "সাহায্য পাঠাও", "এসওএস",
    ],
    "share_location": [
        r"\b(share my location|start sharing)\b",
        "लोकेशन साझा", "स्थान साझा",
        "অবস্থান শেয়ার", "লোকেশন শেয়ার",
    ],
    "stop_sharing": [
        r"\b(stop sharing|disable location sharing)\b",
        "लोकेशन साझा करना बंद", "शेयरिंग बंद",
        "লোকেশন শেয়ার বন্ধ", "শেয়ার করা বন্ধ",
    ],
    "repeat": [
        r"\b(repeat|say that again)\b",
        "फिर से बोलो", "दोहराओ",
        "আবার বলো", "পুনরায় বলো",
    ],
}


def classify(text: str):
    cleaned = text.lower().strip()

    for intent, patterns in PATTERNS.items():
        for pattern in patterns:
            if any(ord(char) > 127 for char in pattern):
                matched = pattern in cleaned
            else:
                matched = re.search(pattern, cleaned) is not None

            if matched:
                return {
                    "intent": intent,
                    "confidence": 0.92,
                    "destination": None,
                    "method": "rule-based",
                }

    return {
        "intent": "unknown",
        "confidence": 0.25,
        "destination": None,
        "method": "rule-based-fallback",
    }


def respond(message: str, location: dict | None = None, language: str = "en"):
    result = classify(message)
    intent = result["intent"]

    lang = language.lower().split("-")[0]

    replies = {
        "en": {
            "greeting": "Hello. NAVIS is ready to assist you. How may I help?",
            "help": "You can ask for your location, directions, device status, time, or SOS assistance.",
            "location": "I do not have a location fix yet. Please enable location or start the simulation.",
            "navigate": "Navigation request recognised. Please use destination search on the navigation page to calculate a route. GPS directions cannot detect every obstacle or traffic condition.",
            "stop_navigation": "Navigation stop request received. Use the Stop Navigation control to end the active route.",
            "device_status": "The prototype is in simulation mode. No physical cane is connected, so hardware and battery readings are unavailable.",
            "sos": "SOS request recognised. Use the red SOS control and confirm to create an emergency event. This demo does not contact emergency services.",
            "share_location": "Location sharing is permission-controlled. Open the sharing control to enable it for an authorised caregiver.",
            "stop_sharing": "You can stop location sharing from the privacy control on your dashboard.",
            "repeat": "There is no previous spoken instruction in this session yet.",
            "unknown": "I am not sure I understood. Try asking for your location, directions, device status, or help.",
        },
        "hi": {
            "greeting": "नमस्ते। NAVIS आपकी सहायता के लिए तैयार है। मैं आपकी क्या मदद कर सकता हूँ?",
            "help": "आप मुझसे अपनी लोकेशन, रास्ता, डिवाइस की स्थिति, समय या आपातकालीन सहायता के बारे में पूछ सकते हैं।",
            "location": "अभी मेरी ओर आपकी लोकेशन उपलब्ध नहीं है। कृपया लोकेशन चालू करें या सिमुलेशन शुरू करें।",
            "navigate": "आपका रास्ता खोजने का अनुरोध मिला। रास्ता तय करने के लिए नेविगेशन पेज पर डेस्टिनेशन सर्च का उपयोग करें। GPS हर बाधा या ट्रैफिक की जानकारी नहीं दे सकता।",
            "stop_navigation": "नेविगेशन रोकने का अनुरोध मिला। सक्रिय रास्ता बंद करने के लिए Stop Navigation बटन दबाएँ।",
            "device_status": "यह प्रोटोटाइप सिमुलेशन मोड में है। कोई वास्तविक स्मार्ट छड़ी जुड़ी नहीं है, इसलिए हार्डवेयर और बैटरी की जानकारी उपलब्ध नहीं है।",
            "sos": "आपातकालीन अनुरोध पहचाना गया। SOS बनाने के लिए लाल SOS बटन दबाकर पुष्टि करें। यह डेमो आपातकालीन सेवाओं को कॉल नहीं करता।",
            "share_location": "लोकेशन साझा करना अनुमति पर निर्भर है। अधिकृत देखभालकर्ता के लिए डैशबोर्ड पर शेयरिंग चालू करें।",
            "stop_sharing": "आप डैशबोर्ड की प्राइवेसी सेटिंग से लोकेशन साझा करना बंद कर सकते हैं।",
            "repeat": "इस सत्र में अभी दोहराने के लिए कोई पिछला निर्देश नहीं है।",
            "unknown": "मैं आपका अनुरोध समझ नहीं पाया। अपनी लोकेशन, रास्ते, डिवाइस की स्थिति या सहायता के बारे में पूछें।",
        },
        "bn": {
            "greeting": "নমস্কার। NAVIS আপনাকে সাহায্য করার জন্য প্রস্তুত। আমি কীভাবে সাহায্য করতে পারি?",
            "help": "আপনি আপনার অবস্থান, রাস্তা, ডিভাইসের অবস্থা, সময় অথবা জরুরি সহায়তা সম্পর্কে জানতে পারেন।",
            "location": "এখনও আপনার অবস্থানের তথ্য পাওয়া যায়নি। অনুগ্রহ করে লোকেশন চালু করুন অথবা সিমুলেশন শুরু করুন।",
            "navigate": "আপনার রাস্তা খোঁজার অনুরোধ পাওয়া গেছে। রুট তৈরি করতে নেভিগেশন পেজের ডেস্টিনেশন সার্চ ব্যবহার করুন। GPS সব বাধা বা ট্রাফিক শনাক্ত করতে পারে না।",
            "stop_navigation": "নেভিগেশন বন্ধ করার অনুরোধ পাওয়া গেছে। সক্রিয় রুট বন্ধ করতে Stop Navigation নিয়ন্ত্রণ ব্যবহার করুন।",
            "device_status": "প্রোটোটাইপটি সিমুলেশন মোডে চলছে। কোনো বাস্তব স্মার্ট ক্যান সংযুক্ত নেই, তাই হার্ডওয়্যার ও ব্যাটারির তথ্য পাওয়া যাচ্ছে না।",
            "sos": "জরুরি সহায়তার অনুরোধ শনাক্ত হয়েছে। SOS তৈরি করতে লাল SOS বোতাম চাপুন এবং নিশ্চিত করুন। এই ডেমো জরুরি পরিষেবায় যোগাযোগ করে না।",
            "share_location": "লোকেশন শেয়ার করার জন্য অনুমতি প্রয়োজন। অনুমোদিত পরিচর্যাকারীর জন্য ড্যাশবোর্ডে শেয়ারিং চালু করুন।",
            "stop_sharing": "ড্যাশবোর্ডের প্রাইভেসি নিয়ন্ত্রণ থেকে লোকেশন শেয়ারিং বন্ধ করতে পারবেন।",
            "repeat": "এই সেশনে পুনরাবৃত্তি করার মতো কোনো আগের নির্দেশ নেই।",
            "unknown": "আমি আপনার কথা বুঝতে পারিনি। আপনার অবস্থান, রাস্তা, ডিভাইসের অবস্থা অথবা সাহায্য সম্পর্কে জিজ্ঞাসা করুন।",
        },
    }

    if lang not in replies:
        lang = "en"

    if intent == "location" and location:
        if lang == "hi":
            reply = (
                f"आपकी पिछली रिकॉर्ड की गई लोकेशन का अक्षांश "
                f"{location['latitude']:.5f} और देशांतर "
                f"{location['longitude']:.5f} है। यह {location['mode']} डेटा है।"
            )
        elif lang == "bn":
            reply = (
                f"আপনার সর্বশেষ রেকর্ড করা অবস্থানের অক্ষাংশ "
                f"{location['latitude']:.5f} এবং দ্রাঘিমাংশ "
                f"{location['longitude']:.5f}। এটি {location['mode']} ডেটা।"
            )
        else:
            reply = (
                f"Your last recorded position is latitude "
                f"{location['latitude']:.5f}, longitude "
                f"{location['longitude']:.5f}. This is {location['mode']} data."
            )

    elif intent == "time":
        current_time = datetime.now().astimezone().strftime("%I:%M %p")
        if lang == "hi":
            reply = f"अभी सर्वर का समय {current_time} है।"
        elif lang == "bn":
            reply = f"এখন সার্ভারের সময় {current_time}।"
        else:
            reply = f"The current server time is {current_time}."

    else:
        reply = replies[lang].get(intent, replies[lang]["unknown"])

    return {**result, "reply": reply}

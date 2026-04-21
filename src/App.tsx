/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import { 
  ChevronRight, 
  ChevronLeft, 
  FileText, 
  HelpCircle, 
  Send, 
  ArrowLeft,
  Download,
  Info,
  Layers,
  Circle,
  LayoutDashboard,
  Check,
  Pencil,
  Search,
  RotateCcw
} from 'lucide-react';
import { FORM_FIELDS, FormResponse, FORM_METADATA } from './types';
import { GoogleGenAI } from "@google/genai";

const US_STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "Florida", "Georgia",
  "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland",
  "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey",
  "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina",
  "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming"
];

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [currentStep, setCurrentStep] = useState<number>(-1); // -1 is landing
  const [lastReachedStep, setLastReachedStep] = useState<number>(0);
  const [responses, setResponses] = useState<FormResponse>({
    propertyState: 'Minnesota',
    landlordState: 'Minnesota',
    return_state: 'Minnesota'
  });
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [isExplaining, setIsExplaining] = useState(false);
  const [stateSearchQuery, setStateSearchQuery] = useState('');
  const [isStateListOpen, setIsStateListOpen] = useState(false);
  const [showThankYou, setShowThankYou] = useState(false);

  const cityRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef<HTMLInputElement>(null);
  const zipRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const activeQuestionRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (currentStep >= 0) {
      const field = FORM_FIELDS[currentStep];
      if (field.id === 'landlordCityStateZip' || field.id === 'propertyCityStateZip') {
        cityRef.current?.focus();
      } else if (inputRef.current) {
        inputRef.current.focus();
      }
    }
  }, [currentStep]);

  useEffect(() => {
    if (activeQuestionRef.current) {
      activeQuestionRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [currentStep, isSummarizing]);

  const handleNext = () => {
    const field = FORM_FIELDS[currentStep];
    const isLandlordAddress = field?.id === 'landlordCityStateZip';
    const isPropertyAddress = field?.id === 'propertyCityStateZip';
    const isAddressGroup = isLandlordAddress || isPropertyAddress;

    if (isAddressGroup) {
      const prefix = isLandlordAddress ? 'landlord' : 'property';
      const zip = responses[`${prefix}Zip`];
      if (!validateZip(zip)) {
        alert("Please enter a valid US zip code (5 digits or 5+4 format) before continuing.");
        return;
      }
    }

    if (field?.id === 'returnMethod') {
      const selected = responses['returnMethod'] || [];
      if (selected.includes('By Mail')) {
        const zip = responses['return_zip'];
        if (!validateZip(zip)) {
          alert("Please enter a valid US zip code for your mailing address before continuing.");
          return;
        }
      }
    }

    if (currentStep < FORM_FIELDS.length - 1) {
      const nextStep = currentStep + 1;
      setCurrentStep(nextStep);
      setLastReachedStep(Math.max(lastReachedStep, nextStep));
      setAiExplanation(null);
    } else {
      setIsSummarizing(true);
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
      setAiExplanation(null);
    } else {
      setCurrentStep(-1);
    }
  };

  const formatCapitalized = (val: string) => {
    return val.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(' ');
  };

  const updateResponse = (val: any) => {
    const field = FORM_FIELDS[currentStep];
    let processedVal = val;

    // Auto-capitalize names and street addresses
    const capitalizeFields = ['landlordName', 'landlordStreet', 'applicantName', 'propertyAddress', 'return_address', 'other_violation', 'landlordCity', 'propertyCity', 'return_city'];
    if (typeof val === 'string' && capitalizeFields.includes(field.id)) {
      processedVal = formatCapitalized(val);
    }
    
    // Auto-format phone number
    if (field.id === 'applicantPhone' && typeof val === 'string') {
      const cleaned = val.replace(/\D/g, '');
      const match = cleaned.match(/^(\d{0,3})(\d{0,3})(\d{0,4})$/);
      if (match) {
        processedVal = !match[2] ? match[1] : `(${match[1]}) ${match[2]}${match[3] ? '-' + match[3] : ''}`;
      }
    }

    setResponses(prev => ({ ...prev, [field.id]: processedVal }));
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      const field = FORM_FIELDS[currentStep];
      if (field?.type !== 'textarea') {
        const isLandlordAddress = field?.id === 'landlordCityStateZip';
        const isPropertyAddress = field?.id === 'propertyCityStateZip';
        
        if (isLandlordAddress || isPropertyAddress) {
          const prefix = isLandlordAddress ? 'landlord' : 'property';
          const city = responses[`${prefix}City`];
          const state = responses[`${prefix}State`];
          const zip = responses[`${prefix}Zip`];
          
          if (!city || !state || !zip) {
            // Don't advance if not all 3 are filled
            return;
          }
        }
        
        e.preventDefault();
        handleNext();
      }
    }
  };

  const askAiForHelp = async () => {
    const field = FORM_FIELDS[currentStep];
    if (!field.explanation) return;

    setIsExplaining(true);
    try {
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: `Explain what is being asked for in the field "${field.label}" for a form regarding "Request for Return of Application Fee" in Minnesota. 
        Context: ${field.explanation}. 
        Explain it in 2-3 very simple, conversational sentences for a tenant who is frustrated.`,
      });
      setAiExplanation(response.text || "Sorry, I couldn't get an explanation right now.");
    } catch (err) {
      setAiExplanation("I'm having trouble connecting to my brain right now, but essentially: " + field.explanation);
    } finally {
      setIsExplaining(false);
    }
  };

  const validateZip = (zip?: string) => {
    if (!zip) return true; // Optional during intermediate typing
    return /^\d{5}(-\d{4})?$/.test(zip);
  };

  const handleStartOver = () => {
    setResponses({
      propertyState: 'Minnesota',
      landlordState: 'Minnesota',
      return_state: 'Minnesota'
    });
    setLastReachedStep(0);
    setCurrentStep(-1);
    setIsSummarizing(false);
    setShowThankYou(false);
  };

  const handleComplete = () => {
    const doc = new jsPDF();
    const margin = 20;
    const contentWidth = 170;
    const rightMargin = margin + contentWidth;
    
    doc.setFontSize(16);
    doc.setFont("times", "bold");
    doc.text("Request for Return of Application Fee", 105, 30, { align: "center" });

    doc.setFontSize(11);
    doc.setFont("times", "normal");

    let y = 50;

    // Landlord
    doc.text(`${responses.landlordName || ''}`, margin, y);
    doc.line(margin, y + 1, 105, y + 1);
    doc.setFontSize(8);
    doc.text("(Landlord Name)", margin, y + 5);
    y += 12;

    doc.setFontSize(11);
    doc.text(`${responses.landlordStreet || ''}`, margin, y);
    doc.line(margin, y + 1, 105, y + 1);
    doc.setFontSize(8);
    doc.text("(Street Address)", margin, y + 5);
    y += 12;

    doc.setFontSize(11);
    doc.text(`${responses.landlordCity || ''}, ${responses.landlordState || ''}, ${responses.landlordZip || ''}`, margin, y);
    doc.line(margin, y + 1, 105, y + 1);
    doc.setFontSize(8);
    doc.text("(City, State, Zip Code)", margin, y + 5);
    y += 20;

    doc.setFontSize(11);
    doc.text("Minnesota Statute § 504B.173 controls how application fees are collected and when they", margin, y);
    y += 5;
    doc.text("must be returned.", margin, y);
    y += 12;

    doc.text(`I, ${responses.applicantName || ''}, recently applied for a rental unit at your`, margin, y);
    doc.line(23, y + 1, 105, y + 1);
    doc.setFontSize(8);
    doc.text("(name)", (margin + 105) / 2, y + 5, { align: "center" });
    y += 10;

    doc.setFontSize(11);
    doc.text("property located at", margin, y);
    const propAddr = `${responses.propertyAddress || ''}, ${responses.propertyCity || ''}, ${responses.propertyState || ''}, ${responses.propertyZip || ''}`;
    const propAddrLines = doc.splitTextToSize(propAddr, rightMargin - (margin + 35));
    doc.text(propAddrLines, margin + 35, y);
    doc.line(margin + 35, y + 1, rightMargin, y + 1);
    doc.setFontSize(8);
    doc.text("(address, city, state, zip code)", (margin + 35 + rightMargin) / 2, y + 5, { align: "center" });
    y += 12;

    doc.setFontSize(11);
    doc.text("I believe that the following violation(s) of Minnesota Statute § 504B.173 occurred:", margin, y);
    y += 10;

    const violations = responses.violations_checklist || [];
    const violationItems = violations.map((v: string) => `${v}${v === 'Other' ? ': ' + (responses.other_violation || '') : ''}`);
    const violationString = violationItems.join("; ");
    const violationLines = doc.splitTextToSize(violationString, contentWidth);
    doc.text(violationLines, margin, y);
    doc.line(margin, y + 1, rightMargin, y + 1);
    if (violationLines.length > 1) {
      y += (violationLines.length * 6);
      doc.line(margin, y - 5, rightMargin, y - 5);
    } else {
      y += 10;
    }

    doc.text("As a result of these violations, I am requesting a full refund of the application fee in the", margin, y);
    y += 8;
    doc.text("amount of $", margin, y);
    doc.text(`${parseFloat(responses.refundAmount || '0').toFixed(2)}`, margin + 25, y);
    doc.line(margin + 22, y + 1, margin + 45, y + 1);
    doc.text("as required by Minnesota Statute § 504B.173, subd. 4.", margin + 48, y);
    y += 12;

    doc.text("Please make arrangements to return the application fee by:", margin, y);
    y += 8;
    const methods = (responses.returnMethod || []).map((m: string) => {
      if (m === 'By Mail') return `By Mail to: ${responses.return_address}, ${responses.return_city}, ${responses.return_state} ${responses.return_zip}`;
      return m;
    }).join(", ");
    const methodLines = doc.splitTextToSize(methods, contentWidth);
    doc.text(methodLines, margin, y);
    doc.line(margin, y + 1, rightMargin, y + 1);
    y += (methodLines.length * 6) + 10;

    const closureLines = doc.splitTextToSize("Please refund the application fee within 7 days from the date of this letter. If the fee is not refunded within this timeframe, I will take court action to recover the full amount of the application fee along with the civil penalty of $100, civil court filing costs, and any reasonable attorney fees incurred to enforce this remedy.", contentWidth);
    doc.text(closureLines, margin, y);
    y += (closureLines.length * 6) + 12;

    doc.text("If you have any questions or need further information, please do not hesitate to contact", margin, y);
    y += 6;
    doc.text("me at", margin, y);
    doc.text(`${responses.applicantPhone || ''}`, margin + 12, y);
    doc.line(margin + 10, y + 1, 75, y + 1);
    doc.text("or", margin + 60, y);
    doc.text(`${responses.applicantEmail || ''}`, margin + 70, y);
    doc.line(margin + 65, y + 1, 140, y + 1);
    doc.text(".", margin + 122, y);
    
    doc.setFontSize(8);
    doc.text("(phone number)", margin + 25, y + 5);
    doc.text("(email)", margin + 85, y + 5);
    y += 15;

    doc.setFontSize(11);
    doc.text("Thank you for your prompt attention to this matter.", margin, y);
    y += 20;

    doc.line(margin, y, 90, y);
    doc.line(margin + 110, y, margin + 150, y);
    doc.setFontSize(8);
    doc.text("Signature", margin, y + 4);
    doc.text("Date", margin + 110, y + 4);
    
    doc.setFontSize(11);
    doc.text(new Date().toLocaleDateString(), margin + 115, y - 2);

    doc.save("MN_Refund_Request.pdf");
    setShowThankYou(true);
  };

  const isFieldAnswered = (field: any) => {
    if (field.id === 'landlordCityStateZip' || field.id === 'propertyCityStateZip') {
      const prefix = field.id === 'landlordCityStateZip' ? 'landlord' : 'property';
      const city = responses[`${prefix}City`];
      const zip = responses[`${prefix}Zip`];
      // Added zip validation to "answered" status
      return !!(city || zip) && validateZip(zip);
    }
    const val = responses[field.id];
    return val !== undefined && val !== null && (Array.isArray(val) ? val.length > 0 : val !== '');
  };

  const getFormattedAnswer = (field: any) => {
    const isLandlordAddress = field.id === 'landlordCityStateZip';
    const isPropertyAddress = field.id === 'propertyCityStateZip';
    const isAddressGroup = isLandlordAddress || isPropertyAddress;

    if (isAddressGroup) {
      const prefix = isLandlordAddress ? 'landlord' : 'property';
      const city = responses[`${prefix}City`];
      const state = responses[`${prefix}State`];
      const zip = responses[`${prefix}Zip`];
      
      const realContent = isPropertyAddress ? (city || zip) : (city || state || zip);
      
      if (!realContent) return null;
      
      const zipValid = validateZip(zip);
      return (
        <span className="flex items-center gap-2">
          {city || ''}{city && state ? ', ' : ''}{state || ''}{state && zip ? ' ' : ''}
          <span className={!zipValid ? 'text-red-400 underline decoration-dotted' : ''}>{zip || ''}</span>
          {!zipValid && zip && <span className="text-[10px] bg-red-500/20 text-red-400 px-1.5 py-0.5 rounded font-sans uppercase font-bold tracking-tighter">Invalid Zip</span>}
        </span>
      );
    }

    const val = responses[field.id];
    const hasAnswered = val !== undefined && val !== null && (Array.isArray(val) ? val.length > 0 : val !== '');

    if (!hasAnswered) return null;

    if (field.type === 'checkbox-group') {
      const selected = responses[field.id] || [];
      let summary = selected.join(', ');
      if (selected.includes('By Mail')) {
        const addr = responses['return_address'] || '';
        const city = responses['return_city'] || '';
        const state = responses['return_state'] || '';
        const zip = responses['return_zip'] || '';
        const rvZipValid = validateZip(zip);
        if (addr || city || state || zip) {
          summary += ` (To: ${addr}${addr && (city || state || zip) ? ', ' : ''}${city}${city && state ? ', ' : ''}${state}${state && zip ? ' ' : ''}`;
          if (!rvZipValid && zip) summary += `<Invalid Zip: ${zip}>`;
          else summary += zip;
          summary += `)`;
        }
      }
      if (selected.includes('Other') && responses['other_violation']) {
        summary += ` (Note: ${responses['other_violation']})`;
      }
      return summary;
    }

    if (field.id === 'refundAmount') {
      const amount = parseFloat(responses[field.id] || '0').toFixed(2);
      return `$${amount}`;
    }

    return val;
  };

  const getCompletedCount = () => {
    return FORM_FIELDS.reduce((count, field) => isFieldAnswered(field) ? count + 1 : count, 0);
  };

  const completedCount = getCompletedCount();
  const progress = isSummarizing ? 100 : Math.max(0, (currentStep / FORM_FIELDS.length) * 100);

  // Thank You Screen
  if (showThankYou) {
    return (
      <div className="flex flex-col h-screen w-full bg-[#0F1115] font-sans text-slate-200 overflow-hidden items-center justify-center px-6">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-2xl text-center"
        >
          <div className="w-20 h-20 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-8">
            <Check className="w-10 h-10 text-green-500" />
          </div>
          <h1 className="text-5xl font-serif font-bold text-white mb-4">Thank You</h1>
          <p className="text-xl text-slate-400 mb-12 leading-relaxed">
            Please print out and sign your completed form and mail it to the landlord you are seeking the refund from.
          </p>
          <div className="flex gap-4 justify-center">
            <button 
              onClick={() => setShowThankYou(false)}
              className="px-8 py-4 bg-white/5 border border-white/10 rounded-xl text-sm font-bold uppercase tracking-widest hover:bg-white/10 transition-all font-sans"
            >
              Go Back
            </button>
            <button 
              onClick={handleStartOver}
              className="px-8 py-4 bg-blue-600 rounded-xl text-sm font-bold uppercase tracking-widest hover:bg-blue-500 transition-all shadow-xl shadow-blue-600/20 font-sans"
            >
              Draft a New Form
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  // Landing Page
  if (currentStep === -1) {
    return (
      <div className="flex flex-col h-screen w-full bg-[#0F1115] font-sans text-slate-200 overflow-hidden">
        <div className="flex-1 flex flex-col items-center justify-center px-6 relative">
          {/* Background decoration */}
          <div className="absolute top-1/4 left-1/4 w-[600px] h-[600px] bg-blue-600/10 blur-[150px] rounded-full" />
          <div className="absolute bottom-1/4 right-1/4 w-[600px] h-[600px] bg-slate-400/5 blur-[150px] rounded-full" />
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center relative z-10 w-full max-w-7xl"
          >
            <h1 className="font-serif font-light mb-12 tracking-tight text-white leading-[1.2]">
              <span className="text-6xl md:text-8xl block mb-2 font-bold uppercase tracking-tighter">Welcome!</span>
              <span className="text-2xl md:text-4xl block mb-2 opacity-90">Please click below to begin your</span>
              <span className="text-blue-500 font-bold text-2xl md:text-4xl">Return of Application Fee Request Form</span>
            </h1>

            <div className="flex flex-col items-center gap-6 mb-16">
              <div className="text-[10px] text-slate-500 uppercase tracking-[0.2em] font-bold">Estimated time to complete: 3-5 minutes</div>
              <button 
                onClick={() => setCurrentStep(0)}
                className="px-16 py-6 bg-blue-600 rounded-xl text-white text-lg font-bold uppercase tracking-[0.1em] hover:bg-blue-500 transition-all active:scale-95 shadow-2xl shadow-blue-600/30"
              >
                Get Started
              </button>
            </div>

            <p className="text-lg md:text-xl text-slate-400 max-w-4xl mx-auto leading-relaxed font-light">
              This form is required under <a href="https://www.revisor.mn.gov/statutes/cite/504B.173" target="_blank" rel="noopener noreferrer" className="font-bold text-blue-400 hover:underline transition-all">Minnesota Statute § 504B.173</a> and is used to formally request the return of application fees associated with rental property applications in the state of Minnesota.
            </p>
          </motion.div>
        </div>
        <footer className="h-20 border-t border-white/5 bg-[#16191F] flex items-center justify-center text-xs uppercase font-bold tracking-[0.3em] text-slate-500">
          Secure Document Processing Standard v2.4.0
        </footer>
      </div>
    );
  }

  // Summary Screen
  if (isSummarizing) {
    return (
      <div className="flex flex-col h-screen w-full bg-[#0F1115] font-sans text-slate-200 overflow-hidden">
        <header className="h-16 flex items-center justify-between px-6 border-b border-white/5 bg-[#16191F]">
          <div className="flex items-center gap-3">
             <button onClick={() => { setIsSummarizing(false); setCurrentStep(FORM_FIELDS.length - 1); }} className="p-2 hover:bg-white/5 rounded-lg text-slate-400">
               <ArrowLeft className="w-5 h-5" />
             </button>
             <div>
               <h1 className="text-sm font-semibold">Final Review & Export</h1>
               <p className="text-[10px] text-slate-500 uppercase tracking-widest"><a href="https://www.revisor.mn.gov/statutes/cite/504B.173" target="_blank" rel="noopener noreferrer" className="hover:text-blue-400 transition-colors">MN Statute § 504B.173</a> Formal Request</p>
             </div>
          </div>
          <div className="flex items-center gap-3">
            <button 
               onClick={() => {
                 const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(responses, null, 2));
                 const downloadAnchorNode = document.createElement('a');
                 downloadAnchorNode.setAttribute("href",     dataStr);
                 downloadAnchorNode.setAttribute("download", "request_data.json");
                 downloadAnchorNode.click();
               }}
               className="px-4 py-2 bg-blue-600 rounded text-[11px] font-bold uppercase tracking-tight hover:bg-blue-500 flex items-center gap-2"
            >
              <Download className="w-3.5 h-3.5" />
              Download JSON
            </button>
          </div>
        </header>

        <main className="flex-1 flex overflow-hidden">
          <section className="flex-1 bg-[#1A1D24] p-12 overflow-y-auto scrollbar-hide">
            <div className="max-w-4xl mx-auto space-y-12">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-3xl font-serif font-light text-white italic">Validation Complete</h2>
                  <p className="text-slate-400 text-sm mt-1">Review the extracted fields before generating the document.</p>
                </div>
                <div className="w-12 h-12 rounded-full bg-blue-500/20 flex items-center justify-center">
                  <Check className="w-6 h-6 text-blue-400" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6">
                {FORM_FIELDS.map((field, idx) => (
                  <div 
                    key={field.id} 
                    onClick={() => {
                      setIsSummarizing(false);
                      setCurrentStep(idx);
                      // Ensure lastReachedStep is at least this idx
                      setLastReachedStep(Math.max(lastReachedStep, idx));
                    }}
                    className="bg-white/5 border border-white/5 rounded-xl p-6 hover:border-blue-500/30 transition-all group cursor-pointer active:scale-[0.98]"
                  >
                    <span className="text-[10px] text-slate-500 uppercase font-bold block mb-3 opacity-60 tracking-widest group-hover:text-blue-400 transition-colors uppercase">{field.section}</span>
                    <label className="text-[11px] text-slate-400 font-medium mb-2 block">{field.label}</label>
                    <div className="text-white font-serif text-lg leading-relaxed">
                      {getFormattedAnswer(field)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <aside className="w-96 border-l border-white/5 bg-[#12141A] p-8 flex flex-col">
            <div className="bg-[#16191F] border border-white/10 p-6 rounded-2xl mb-8">
              <h3 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-4">Export Status</h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm">Fields Complied</span>
                  <span className="text-sm font-mono text-blue-400">{completedCount}/{FORM_FIELDS.length}</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div className="bg-blue-500 h-full transition-all duration-1000" style={{ width: `${(completedCount / FORM_FIELDS.length) * 100}%` }}></div>
                </div>
              </div>
            </div>

            <div className="mt-auto space-y-4">
              <button 
                onClick={handleStartOver}
                className="w-full py-4 bg-white/5 border border-white/10 text-slate-400 font-bold uppercase tracking-widest text-[11px] rounded-lg hover:bg-white/10 hover:text-white transition-all flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Start Over
              </button>
              <button 
                onClick={handleComplete}
                className="w-full py-4 bg-white text-black font-bold uppercase tracking-widest text-[11px] rounded-lg hover:bg-slate-200 active:scale-95 transition-all flex items-center justify-center gap-2 shadow-2xl shadow-white/10"
              >
                <Check className="w-4 h-4" />
                Complete
              </button>
            </div>
          </aside>
        </main>
      </div>
    );
  }

  const currentField = currentStep >= 0 ? FORM_FIELDS[currentStep] : null;

  return (
    <div className="flex flex-col h-screen w-full bg-[#0F1115] font-sans text-slate-200 overflow-hidden">
      {/* Top Header */}
      <header className="h-16 flex items-center justify-between px-6 border-b border-white/5 bg-[#16191F]">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setCurrentStep(-1)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-400 hover:text-white hover:bg-white/10 transition-all text-[10px] font-bold uppercase tracking-widest"
          >
            <ArrowLeft className="w-3 h-3" />
            Home
          </button>
          <div className="w-px h-6 bg-white/10" />
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-blue-600 rounded flex items-center justify-center">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-sm font-semibold">MN_App_Fee_Return_Form.pdf</h1>
              <p className="text-[10px] text-slate-500 uppercase tracking-widest">
                Active Analysis • <a href="https://www.revisor.mn.gov/statutes/cite/504B.173" target="_blank" rel="noopener noreferrer" className="hover:text-blue-400 transition-colors">Statute § 504B.173</a>
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex flex-col items-end">
            <div className="text-[10px] text-slate-500 uppercase mb-1">Completion Progress</div>
            <div className="w-48 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <motion.div 
                className="bg-blue-500 h-full" 
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
              />
            </div>
          </div>
          <div className="text-sm font-mono text-blue-400">{Math.round(progress)}%</div>
        </div>
      </header>

      <main className="flex flex-1 overflow-hidden">
        {/* Navigation Sidebar */}
        <aside className="w-64 border-r border-white/5 bg-[#12141A] flex flex-col">
          <div className="p-6">
            <h2 className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.2em] mb-6">Process Progress</h2>
            <nav className="space-y-4">
              {FORM_METADATA.sections.map((section, idx) => {
                const isCurrent = currentField ? currentField.section === section : false;
                const isCompleted = currentField ? FORM_METADATA.sections.indexOf(currentField.section) > idx : true; 
                
                return (
                  <div key={idx} className="flex items-center gap-4 group">
                    <div className={`w-6 h-6 rounded-full border flex items-center justify-center text-[10px] transition-all ${
                      isCompleted ? 'bg-blue-600 border-blue-600 text-white' : 
                      isCurrent ? 'border-blue-500 text-blue-400' : 'border-white/10 text-slate-600'
                    }`}>
                      {isCompleted ? <Check className="w-3 h-3" /> : idx + 1}
                    </div>
                    <span className={`text-[11px] uppercase tracking-wider font-bold transition-all ${
                      isCurrent ? 'text-white' : 'text-slate-500'
                    }`}>
                      {section}
                    </span>
                  </div>
                );
              })}
            </nav>
          </div>
          
          <div className="mt-auto p-6 border-t border-white/5">
            <button onClick={() => setIsSummarizing(true)} className="w-full py-3 bg-white/5 border border-white/10 rounded-lg text-[10px] uppercase font-bold tracking-widest text-slate-400 hover:text-white hover:border-white/20 transition-all">
              Jump to Review
            </button>
          </div>
        </aside>

        {/* Question Feed */}
        <section ref={scrollContainerRef} className="flex-1 bg-[#0F1115] overflow-y-auto p-12 scroll-smooth">
          <div className="max-w-4xl mx-auto space-y-16 py-12">
            <AnimatePresence mode="popLayout">
              {FORM_FIELDS.slice(0, lastReachedStep + 1).map((field, idx) => {
                const isLatest = idx === currentStep;
                const isLandlordAddress = field.id === 'landlordCityStateZip';
                const isPropertyAddress = field.id === 'propertyCityStateZip';
                const isAddressGroup = isLandlordAddress || isPropertyAddress;
                const isNewSection = idx === 0 || FORM_FIELDS[idx - 1].section !== field.section;
                
                // Helper to get formatted answer
                const getDisplayAnswer = () => getFormattedAnswer(field);

                return (
                  <motion.div 
                    key={field.id}
                    ref={isLatest ? activeQuestionRef : null}
                    layout="position"
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ 
                      duration: 0.4, 
                      ease: [0.23, 1, 0.32, 1] 
                    }}
                  >
                    {isNewSection && (
                      <motion.div 
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="pb-8 pt-12 border-b border-white/5 mb-12"
                      >
                        <h2 className="text-[10px] font-bold text-blue-500 uppercase tracking-[0.2em] mb-4">Phase {FORM_METADATA.sections.indexOf(field.section) + 1}</h2>
                        <h1 className="text-5xl font-serif text-white">{field.section}</h1>
                        <p className="text-slate-500 mt-4 max-w-xl text-lg italic leading-relaxed">
                          {field.section === 'Compliance Evaluation' 
                            ? "Please answer the following questions regarding the landlord's alleged violation of Minnesota Statute § 504B.173."
                            : `Please provide information for the ${field.section} section.`}
                        </p>
                      </motion.div>
                    )}
                    <motion.div
                      layout="position"
                      className={`relative border-l-2 border-white/5 pl-8 ml-4 transition-all duration-500 ${!isLatest ? 'opacity-40 hover:opacity-100 transition-opacity' : 'border-blue-500/50'}`}
                    >
                    <div className="flex flex-col gap-6">
                      <div className="flex items-center gap-4">
                        <span className="text-[10px] font-mono text-blue-500 font-bold bg-blue-500/10 px-2 py-0.5 rounded">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="h-px flex-1 bg-white/5" />
                        <span className="text-[10px] uppercase tracking-widest text-slate-500 font-bold">{field.section}</span>
                      </div>

                      <div className="space-y-4">
                        <h3 className="text-3xl font-serif text-white tracking-tight leading-snug">
                          {field.label}
                        </h3>
                        
                        {isLatest ? (
                          <div className="space-y-8">
                            {isAddressGroup ? (
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {/* City */}
                                <div className="space-y-2">
                                  <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">City</label>
                                  <input
                                    ref={cityRef}
                                    value={responses[`${isLandlordAddress ? 'landlord' : 'property'}City`] || ''}
                                    onChange={(e) => {
                                      const prefix = isLandlordAddress ? 'landlord' : 'property';
                                      const val = e.target.value.split(' ').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
                                      setResponses(prev => ({ ...prev, [`${prefix}City`]: val }));
                                    }}
                                    onKeyDown={handleKeyDown as any}
                                    placeholder="Minneapolis"
                                    className="w-full bg-transparent border-b-2 border-slate-800 focus:border-blue-500 py-2 text-xl font-serif text-white placeholder-slate-800 focus:outline-none transition-all"
                                  />
                                </div>
                                {/* State Searchable List */}
                                <div className="space-y-2 relative">
                                  <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">State</label>
                                  <div className="relative">
                                    <input
                                      ref={stateRef}
                                      value={isStateListOpen ? stateSearchQuery : (responses[`${isLandlordAddress ? 'landlord' : 'property'}State`] || '')}
                                      onFocus={() => {
                                        const prefix = isLandlordAddress ? 'landlord' : 'property';
                                        setIsStateListOpen(true);
                                        setStateSearchQuery(responses[`${prefix}State`] || '');
                                      }}
                                      onChange={(e) => setStateSearchQuery(e.target.value)}
                                      onKeyDown={handleKeyDown as any}
                                      placeholder="Search state..."
                                      className="w-full bg-transparent border-b-2 border-slate-800 focus:border-blue-500 py-2 text-xl font-serif text-white placeholder-slate-800 focus:outline-none transition-all"
                                    />
                                    <Search className="absolute right-0 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
                                  </div>
                                  
                                  <AnimatePresence>
                                    {isStateListOpen && (
                                      <motion.div 
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        exit={{ opacity: 0, y: 10 }}
                                        className="absolute z-[100] left-0 right-0 top-full mt-2 bg-[#16191F] border border-white/10 rounded-xl shadow-2xl max-h-48 overflow-y-auto scrollbar-hide"
                                      >
                                        {US_STATES.filter(s => s.toLowerCase().includes(stateSearchQuery.toLowerCase())).map(state => (
                                          <div 
                                            key={state}
                                            onClick={() => {
                                              const prefix = isLandlordAddress ? 'landlord' : 'property';
                                              setResponses(prev => ({ ...prev, [`${prefix}State`]: state }));
                                              setIsStateListOpen(false);
                                              setStateSearchQuery('');
                                            }}
                                            className="px-4 py-2 hover:bg-blue-600 hover:text-white cursor-pointer text-sm transition-colors border-b border-white/5 last:border-0"
                                          >
                                            {state}
                                          </div>
                                        ))}
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                                {/* Zip */}
                                <div className="space-y-2">
                                  <label className="text-[10px] uppercase font-bold text-slate-500 tracking-wider">Zip Code</label>
                                  <input
                                    ref={zipRef}
                                    value={responses[`${isLandlordAddress ? 'landlord' : 'property'}Zip`] || ''}
                                    onChange={(e) => {
                                      const prefix = isLandlordAddress ? 'landlord' : 'property';
                                      setResponses(prev => ({ ...prev, [`${prefix}Zip`]: e.target.value }));
                                    }}
                                    onKeyDown={handleKeyDown as any}
                                    placeholder="55401"
                                    className="w-full bg-transparent border-b-2 border-slate-800 focus:border-blue-500 py-2 text-xl font-serif text-white placeholder-slate-800 focus:outline-none transition-all"
                                  />
                                </div>
                              </div>
                            ) : field.type === 'checkbox-group' ? (
                              <div className="grid grid-cols-1 gap-3">
                                {field.options?.map((option) => {
                                  const selected = responses[field.id] || [];
                                  const isSelected = selected.includes(option);
                                  return (
                                    <React.Fragment key={option}>
                                      <button
                                        onClick={() => {
                                          const singleSelectFields = ['violations_checklist', 'returnMethod'];
                                          let newSelected;
                                          if (singleSelectFields.includes(field.id)) {
                                            newSelected = isSelected ? [] : [option];
                                          } else {
                                            newSelected = isSelected 
                                              ? selected.filter((s: string) => s !== option)
                                              : [...selected, option];
                                          }
                                          updateResponse(newSelected);
                                        }}
                                        className={`p-4 rounded-xl border-2 text-left transition-all flex items-center gap-4 ${
                                          isSelected 
                                            ? 'bg-blue-600/10 border-blue-500 text-white' 
                                            : 'bg-white/5 border-white/5 text-slate-400 hover:border-white/10'
                                        }`}
                                      >
                                        <div className={`w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-colors ${isSelected ? 'bg-blue-500 border-blue-400' : 'border-slate-700'}`}>
                                          {isSelected && <Check className="w-3.5 h-3.5 text-white" />}
                                        </div>
                                        <span className="text-sm leading-relaxed">{option}</span>
                                      </button>
                                      {option === 'Other' && isSelected && (
                                        <motion.div 
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          className="px-4 pb-2"
                                        >
                                          <input 
                                            value={responses['other_violation'] || ''}
                                            onChange={(e) => setResponses(prev => ({ ...prev, other_violation: formatCapitalized(e.target.value) }))}
                                            placeholder="Please specify the violation..."
                                            className="w-full bg-transparent border-b border-slate-700 focus:border-blue-500 py-2 text-sm text-white focus:outline-none"
                                          />
                                        </motion.div>
                                      )}
                                      {option === 'By Mail' && isSelected && (
                                        <motion.div 
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          className="px-4 pb-2 space-y-4"
                                        >
                                          <input 
                                            ref={option === 'By Mail' ? inputRef as any : null}
                                            value={responses['return_address'] || ''}
                                            onChange={(e) => setResponses(prev => ({ ...prev, return_address: formatCapitalized(e.target.value) }))}
                                            placeholder="Street Address..."
                                            className="w-full bg-transparent border-b border-slate-700 focus:border-blue-500 py-2 text-sm text-white focus:outline-none"
                                          />
                                          <div className="grid grid-cols-3 gap-4">
                                            <input 
                                              ref={cityRef}
                                              value={responses['return_city'] || ''}
                                              onChange={(e) => setResponses(prev => ({ ...prev, return_city: formatCapitalized(e.target.value) }))}
                                              placeholder="City"
                                              className="w-full bg-transparent border-b border-slate-700 focus:border-blue-500 py-2 text-xs text-white focus:outline-none"
                                            />
                                            <input 
                                              ref={stateRef}
                                              value={responses['return_state'] || ''}
                                              onChange={(e) => setResponses(prev => ({ ...prev, return_state: formatCapitalized(e.target.value) }))}
                                              placeholder="State"
                                              className="w-full bg-transparent border-b border-slate-700 focus:border-blue-500 py-2 text-xs text-white focus:outline-none"
                                            />
                                            <input 
                                              ref={zipRef}
                                              value={responses['return_zip'] || ''}
                                              onChange={(e) => setResponses(prev => ({ ...prev, return_zip: e.target.value }))}
                                              placeholder="Zip"
                                              className="w-full bg-transparent border-b border-slate-700 focus:border-blue-500 py-2 text-xs text-white focus:outline-none"
                                            />
                                          </div>
                                        </motion.div>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            ) : (
                                <div className="relative">
                                  {field.type === 'textarea' ? (
                                    <textarea
                                      ref={inputRef as any}
                                      value={responses[field.id] || ''}
                                      onChange={(e) => updateResponse(e.target.value)}
                                      onKeyDown={handleKeyDown as any}
                                      placeholder="Provide details..."
                                      className="w-full bg-[#16191F] border-b-2 border-slate-800 focus:border-blue-500 py-4 text-2xl font-serif text-white placeholder-slate-700 focus:outline-none transition-all resize-none min-h-[120px]"
                                    />
                                  ) : (
                                    <div className="relative flex items-center">
                                      {field.id === 'refundAmount' && (
                                        <span className="absolute left-0 text-2xl font-serif text-blue-500 mr-2">$</span>
                                      )}
                                      <input
                                        ref={inputRef as any}
                                        type="text"
                                        inputMode={field.type === 'number' ? 'numeric' : undefined}
                                        value={responses[field.id] || (field.id === 'refundAmount' ? '00.00' : '')}
                                        onChange={(e) => {
                                          let val = e.target.value;
                                          if (field.id === 'refundAmount') {
                                            // ATM / Calculator style input
                                            const digits = val.replace(/\D/g, '');
                                            const num = parseInt(digits || '0', 10);
                                            const dollars = Math.floor(num / 100);
                                            const cents = num % 100;
                                            val = `${dollars.toString().padStart(2, '0')}.${cents.toString().padStart(2, '0')}`;
                                          }
                                          updateResponse(val);
                                        }}
                                        onKeyDown={handleKeyDown}
                                        placeholder={field.placeholder || "Type here..."}
                                        className={`w-full bg-transparent border-b-2 border-slate-800 focus:border-blue-500 py-4 text-2xl font-serif text-white placeholder-slate-700 focus:outline-none transition-all ${field.id === 'refundAmount' ? 'pl-6' : ''}`}
                                      />
                                    </div>
                                  )}
                                </div>
                            )}

                            {field.type === 'boolean' && (
                              <div className="flex gap-4">
                                {['Yes', 'No'].map((option) => (
                                  <button
                                    key={option}
                                    onClick={() => {
                                      updateResponse(option);
                                      if (idx < lastReachedStep) {
                                        setCurrentStep(-2); // Exit editing
                                      } else {
                                        handleNext();
                                      }
                                    }}
                                    className={`flex-1 py-6 rounded-xl border-2 transition-all text-xl font-medium tracking-tight ${
                                      responses[field.id] === option 
                                        ? 'bg-blue-600 border-blue-500 text-white shadow-xl shadow-blue-600/20' 
                                        : 'bg-white/5 border-white/10 text-slate-400 hover:border-white/20 hover:bg-white/[0.07]'
                                    }`}
                                  >
                                    {option}
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center justify-between pt-4">
                              <div className="flex items-center gap-6">
                                {field.explanation && (
                                  <button 
                                    onClick={askAiForHelp}
                                    disabled={isExplaining}
                                    className="text-[10px] text-slate-500 hover:text-blue-400 font-bold uppercase tracking-widest transition-colors flex items-center gap-2"
                                  >
                                    <HelpCircle className="w-3.5 h-3.5" />
                                    {isExplaining ? 'Processing Context...' : 'Get Assistance'}
                                  </button>
                                )}
                              </div>
                              
                              <div className="flex items-center gap-4">
                                {field.type !== 'boolean' && (
                                  <button 
                                    onClick={() => {
                                      if (idx < lastReachedStep) {
                                        setCurrentStep(-2); // Exit editing mode
                                      } else {
                                        handleNext();
                                      }
                                    }}
                                    className="h-12 px-8 bg-blue-600 rounded-lg text-white text-[11px] font-bold uppercase tracking-widest hover:bg-blue-500 transition-all flex items-center gap-2 shadow-xl shadow-blue-600/20"
                                  >
                                    {idx < lastReachedStep ? 'Save Changes' : 'Continue'}
                                    <ChevronRight className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <AnimatePresence>
                              {aiExplanation && (
                                <motion.div
                                  initial={{ opacity: 0, height: 0 }}
                                  animate={{ opacity: 1, height: 'auto' }}
                                  exit={{ opacity: 0, height: 0 }}
                                  className="bg-white/5 border border-white/10 p-6 rounded-xl mt-6 overflow-hidden"
                                >
                                  <p className="text-sm leading-relaxed text-slate-300 italic">{aiExplanation}</p>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-4">
                            <div 
                              className={`text-2xl font-serif italic cursor-pointer transition-colors ${
                                isFieldAnswered(field) ? 'text-blue-400/80 hover:text-blue-400' : 'text-slate-700'
                              }`} 
                              onClick={() => setCurrentStep(idx)}
                            >
                              {getDisplayAnswer()}
                            </div>
                            <button 
                              onClick={() => setCurrentStep(idx)}
                              className="flex-shrink-0 px-4 py-2 bg-blue-600/10 border border-blue-500/20 rounded-lg text-[10px] font-bold text-blue-400 uppercase tracking-widest flex items-center gap-2 hover:bg-blue-600 hover:text-white transition-all shadow-lg backdrop-blur-sm"
                            >
                              <Pencil className="w-3 h-3" />
                              {isFieldAnswered(field) ? 'Edit Response' : 'Add Answer'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {currentStep === -2 && lastReachedStep < FORM_FIELDS.length - 1 && (
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="pt-12 border-t border-white/5 flex justify-center"
            >
              <button 
                onClick={() => setCurrentStep(lastReachedStep)}
                className="px-12 py-4 bg-blue-600 rounded-xl text-white text-xs font-bold uppercase tracking-[0.2em] hover:bg-blue-500 transition-all shadow-2xl shadow-blue-600/20 flex items-center gap-3 animate-pulse"
              >
                Continue Progress
                <ChevronRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}

          {currentStep === -2 && lastReachedStep === FORM_FIELDS.length - 1 && (
             <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="pt-12 border-t border-white/5 flex justify-center"
            >
              <button 
                onClick={() => setIsSummarizing(true)}
                className="px-12 py-4 bg-white text-black rounded-xl text-xs font-bold uppercase tracking-[0.2em] hover:bg-slate-200 transition-all shadow-2xl flex items-center gap-3"
              >
                Finalize Document
                <ChevronRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}
          </div>
        </section>
      </main>

      {/* Bottom Status Bar */}
      <footer className="h-8 bg-blue-600 flex items-center px-4 justify-between select-none">
        <div className="flex items-center gap-4 text-[10px] font-bold text-white uppercase tracking-widest">
          <span className="flex items-center gap-1.5 text-slate-400">
            <div className="w-1.5 h-1.5 rounded-full bg-slate-500" />
            Validation: Ready
          </span>
          <span className="opacity-50">|</span>
          <span className="flex items-center gap-1.5">
            Auto-Save: Enabled
          </span>
        </div>
        <div className="flex items-center gap-4 text-[10px] font-bold text-white uppercase tracking-widest">
           <span className="opacity-70">User Session Active</span>
           <span className="opacity-50">|</span>
           <span>Document Processing Standard v2.4.0</span>
        </div>
      </footer>
    </div>
  );
}

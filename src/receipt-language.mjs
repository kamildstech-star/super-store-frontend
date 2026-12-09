const labels={
  tel:['Tel:','فون:'],
  sample:['Sample sales receipt','نمونہ: فروخت کی رسید'],
  sales:['Sales receipt','فروخت کی رسید'],
  refundReceipt:['Refund receipt','رقم کی واپسی کی رسید'],
  khataReceipt:['Khata payment receipt','کھاتے کی ادائیگی کی رسید'],
  originalSale:['Original sale','اصل فروخت'],
  orderDay:['Order day','آرڈر کا دن'],
  date:['Date','تاریخ'],
  dueDate:['Due date','ادائیگی کی آخری تاریخ'],
  reason:['Reason','وجہ'],
  customer:['Customer','گاہک'],
  item:['Item','سامان'],
  returnedItem:['Returned item','واپس کیا گیا سامان'],
  amount:['Amount','رقم'],
  refund:['Refund','واپسی کی رقم'],
  restocked:['Restocked','اسٹاک میں واپس'],
  notRestocked:['Not restocked','اسٹاک میں واپس نہیں'],
  refundTotal:['Refund total','واپسی کی کل رقم'],
  udharReduced:['Udhar reduced','ادھار میں کمی'],
  cashRefund:['Cash refund','نقد واپس'],
  total:['Total','کل رقم'],
  payment:['Payment','ادائیگی'],
  cash:['Cash','نقد'],
  credit:['Udhar','ادھار'],
  split:['Cash + Udhar','نقد اور ادھار'],
  card:['Card','کارڈ'],
  bankTransfer:['Bank transfer','بینک ٹرانسفر'],
  cashReceived:['Cash received','وصول شدہ نقد'],
  udharAtSale:['Udhar at sale','فروخت کے وقت ادھار'],
  change:['Change','بقایا نقد واپس'],
  legacy:['Original cash received and change were not recorded.','اصل وصول شدہ نقد اور واپس کی گئی رقم درج نہیں ہیں۔'],
  reversed:['Reversed entry','منسوخ شدہ اندراج'],
  cashCollected:['Cash collected','وصول شدہ نقد'],
  reference:['Reference','حوالہ'],
  discount:['off','رعایت'],
};

export const receiptLanguage=value=>value==='ur'?'ur':'en';
export const receiptDirection=value=>receiptLanguage(value)==='ur'?'rtl':'ltr';
export const receiptLabel=(lang,key)=>labels[key]?.[receiptLanguage(lang)==='ur'?1:0]??'';

export function receiptPaymentLabel(lang,method,cashPaid){
  const key=method==='credit'&&Number(cashPaid)>0?'split':
    {cash:'cash',credit:'credit',card:'card',bank_transfer:'bankTransfer'}[method];
  return receiptLabel(lang,key)||'—';
}

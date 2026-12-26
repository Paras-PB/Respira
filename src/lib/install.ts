interface Prompt extends Event {prompt():Promise<void>}
let offer:Prompt|undefined;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();
  offer=event as Prompt;
});
export async function install(){
  if (!offer) return false;
  const next=offer;
  offer=undefined;
  await next.prompt();
  return true;
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>{
    void navigator.serviceWorker.register('/sw.js').catch(()=>console.warn('Offline setup unavailable'));
  });
}

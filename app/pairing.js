/* A Back/Forward-restored login page checks the existing HttpOnly pairing. */
(function(root){
  'use strict';
  function setupPairingReturn(doc,view){
    let active=null,disposed=false;
    function cancel(){const previous=active;active=null;if(previous){view.clearTimeout(previous.timer);previous.controller.abort();}}
    async function check(){
      if(disposed||active||doc.hidden)return;
      const request={controller:new view.AbortController(),timer:null};active=request;
      request.timer=view.setTimeout(()=>request.controller.abort(),10000);
      try{
        const response=await view.fetch('/remote/status',{credentials:'same-origin',cache:'no-store',signal:request.controller.signal});
        if(response.body)await response.body.cancel();
        if(active!==request||disposed)return;
        if(response.status===200){view.location.replace('/');return;}
        const status=doc.getElementById('pairingStatus');if(status)status.hidden=true;
      }catch{
        if(active!==request||disposed)return;
        const status=doc.getElementById('pairingStatus');if(status){status.hidden=false;status.textContent='The PC connection could not be checked. If this browser is already paired, try Return to Seneschal when the PC is available.';}
      }finally{view.clearTimeout(request.timer);if(active===request)active=null;}
    }
    function cleanup(){if(disposed)return;disposed=true;cancel();view.removeEventListener('pageshow',check);view.removeEventListener('online',check);view.removeEventListener('pagehide',hide);doc.removeEventListener('visibilitychange',check);}
    function hide(event){cancel();if(!event.persisted)cleanup();}
    view.addEventListener('pageshow',check);view.addEventListener('online',check);view.addEventListener('pagehide',hide);doc.addEventListener('visibilitychange',check);void check();
    return cleanup;
  }
  function setupPairingForm(doc, view) {
    const form = doc.querySelector('form[action="/remote/pair"]');
    if (!form) return;
    const submit = form.querySelector('button[type="submit"]');
    const status = doc.getElementById('pairingFormStatus');
    const code = form.elements.namedItem('code');
    function show(message) {
      status.textContent = message;
      status.hidden = false;
    }
    form.addEventListener('input', () => code.removeAttribute('aria-invalid'));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const fields = new view.URLSearchParams(new view.FormData(form));
      const controller = new view.AbortController();
      const timeout = view.setTimeout(() => controller.abort(), 10000);
      const request = { credentials: 'same-origin', cache: 'no-store', signal: controller.signal };
      submit.disabled = true;
      show('Connecting this browser to your PC…');
      try {
        const response = await view.fetch(form.action, {
          ...request, method: 'POST', headers: { Accept: 'application/json' }, body: fields
        });
        if (response.status === 400) {
          const { error } = await response.json();
          show(error);
          code.setAttribute('aria-invalid', 'true');
          code.focus();
          return;
        }
        if (response.status !== 204) {
          show('The connection was refused. Check Tailscale and use the address shown on your PC.');
          return;
        }
        const pairing = await view.fetch('/remote/status', request);
        if (pairing.status === 200) {
          view.location.replace('/');
          return;
        }
        if (pairing.status === 401) {
          show('This browser did not keep the pairing cookie. Open this address in a regular tab and allow cookies for this site before requesting a new code.');
          return;
        }
        show('The PC could not confirm the pairing. Use Return to Seneschal to check it before requesting a new code.');
      } catch {
        show('The PC could not confirm the pairing. Use Return to Seneschal to check it before requesting a new code.');
      } finally {
        view.clearTimeout(timeout);
        submit.disabled = false;
      }
    });
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={setupPairingReturn};return;}
  setupPairingReturn(root.document,root);
  setupPairingForm(root.document,root);
})(typeof window==='undefined'?globalThis:window);

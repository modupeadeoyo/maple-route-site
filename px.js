// Meta pixel for Maple Route (dataset "Maple Route website")
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','29509024452070963');fbq('track','PageView');
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-kit],a[href*="selar.com/"]');if(b){var k=b.getAttribute('data-kit')||'selar';fbq('track','InitiateCheckout',{content_name:k});}},true);
document.addEventListener('submit',function(e){var f=e.target;if(f&&(f.name==='guide'||f.name==='level-check'||f.name==='launch'))fbq('track','Lead',{content_name:f.name});},true);
if(location.pathname.indexOf('/level-check')===0||location.pathname.indexOf('/practice-checker')===0)fbq('track','ViewContent',{content_name:location.pathname});

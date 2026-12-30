import {friendlyAddress, prepareUsdtTransfer, assertKeeperAccount} from './usdt-transfer.mjs';

function deadline(p,label,ms=8000){
    let timer;
    return Promise.race([
        p,
        new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error(label)),ms);
        })
    ]).finally(()=>clearTimeout(timer));
}

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

if(typeof document!=='undefined'){
let ui=null,attempt=null,init=null,verifiedOwner=null,paymentBusy=false,prepared=null;
  const payment=document.getElementById('wallet2026-usdt-payment');
  const field=id=>document.getElementById('wallet2026-usdt-'+id);
  const payStatus=field('status'),preview=field('preview'),send=field('send'),receive=field('receive'),connect=field('connect'),connection=field('connection');
  const paymentReport=message=>{if(payStatus)payStatus.textContent=message;};
  const invalidate=()=>{prepared=null;if(send)send.disabled=true;};
  const connectionReport=message=>{if(connection)connection.textContent=message;};
  const connectedToOwner=wallet=>{try{assertKeeperAccount(wallet,verifiedOwner);return true;}catch{return false;}};
  function showConnection(wallet){
   if(!payment||!verifiedOwner)return;
   if(connectedToOwner(wallet)){
    connectionReport('Tonkeeper подключён к подтверждённому USDT-адресу. Повторная подпись не требуется.');
   }else{
    invalidate();
    connectionReport(wallet?'Подключён другой аккаунт или сеть. В Tonkeeper выберите адрес '+friendlyAddress(verifiedOwner,false)+' и подключите его для переводов. Сохранённая подпись не изменена.':'Подключите Tonkeeper для переводов. Сохранённая цифровая подпись уже действует.');
   }
  }
  const enableOwner=address=>{
   verifiedOwner=address;
payment.hidden=false;
   if(receive)receive.value=friendlyAddress(address,false);
   if(preview)preview.disabled=false;
   if(connect)connect.disabled=false;
   if(connection)showConnection(ui?.connector.wallet);
  };
  if(payment&&payment.dataset.verified==='true'&&/^0:[a-f0-9]{64}$/.test(payment.dataset.owner||''))enableOwner(payment.dataset.owner);
  async function getUI(){
   if(!init)init=(async()=>{
    for(let i=0;i<50&&!window.TON_CONNECT_UI?.TonConnectUI;i++)await wait(100);
    if(!window.TON_CONNECT_UI?.TonConnectUI)throw Error('sdk');
    ui=new window.TON_CONNECT_UI.TonConnectUI({manifestUrl:location.origin+'/tonconnect-manifest.json',analytics:{enabled:false}});
    ui.setConnectionNetwork('-239');
    await deadline(ui.connectionRestored,'RESTORE_TIMEOUT');
    if(payment&&ui.connector.onStatusChange)ui.connector.onStatusChange(wallet=>{if(!attempt)showConnection(wallet);});
    return ui;
   })().catch(e=>{init=null;ui=null;throw e;});
   return init;
  }
  if(payment){
   connect?.addEventListener('click',async()=>{
    if(paymentBusy||attempt||!verifiedOwner)return;
    invalidate();paymentBusy=true;connect.disabled=true;preview.disabled=true;
    try{
     const instance=await getUI();instance.connector.unPauseConnection?.();
     if(connectedToOwner(instance.connector.wallet)){showConnection(instance.connector.wallet);return;}
     // Only the old local TonConnect session can be disconnected by this explicit click.
     // The persisted TON Proof and configured address are never modified.
     if(instance.connector.wallet)await deadline(instance.connector.disconnect(),'DISCONNECT_TIMEOUT');
     instance.setConnectRequestParameters(null);
     connectionReport('В Tonkeeper выберите подтверждённый адрес '+friendlyAddress(verifiedOwner,false)+' и разрешите подключение. Повторная цифровая подпись не запрашивается.');
     await instance.openSingleWalletModal('tonkeeper');
     if(instance.connector.wallet)showConnection(instance.connector.wallet);
    }catch{connectionReport('Не удалось подключить Tonkeeper. Сохранённая цифровая подпись не изменена. Повторите подключение.');}
    finally{paymentBusy=false;connect.disabled=false;preview.disabled=false;}
   });
   for(const id of ['recipient','amount','memo'])field(id).addEventListener('input',invalidate);
   preview.addEventListener('click',async()=>{
    if(paymentBusy||attempt||!verifiedOwner)return;
    invalidate();paymentBusy=true;preview.disabled=true;
    const recipient=field('recipient').value.trim(),amount=field('amount').value.trim(),memo=field('memo').value;
    try{
     const instance=await getUI();instance.connector.unPauseConnection?.();
     try{assertKeeperAccount(instance.connector.wallet,verifiedOwner);}
     catch{showConnection(instance.connector.wallet);paymentReport('Используйте кнопку «Подключить Tonkeeper для переводов». Повторная цифровая подпись не требуется.');return;}
     paymentReport('Проверяем баланс USDT и TON, контракт и адрес…');
     const tx=await prepareUsdtTransfer({sender:verifiedOwner,address:recipient,amount,memo});
     assertKeeperAccount(instance.connector.wallet,verifiedOwner);
     if(recipient!==field('recipient').value.trim()||amount!==field('amount').value.trim()||memo!==field('memo').value)throw Error('changed');
     prepared={tx,recipient,amount,memo,owner:verifiedOwner};
     paymentReport('К отправке: '+amount+' USDT (TON Mainnet) → '+recipient+'. '+(memo?'Комментарий: '+memo+'. ':'')+'Прикреплено 0.1 TON на исполнение (не точная комиссия). Проверьте окончательную комиссию в Tonkeeper.');
     send.disabled=false;
    }catch(e){paymentReport('Отправка не подготовлена: '+({insufficient_usdt:'недостаточно USDT',insufficient_ton:'недостаточно TON на исполнение',invalid_recipient:'неверный адрес TON Mainnet',invalid_amount:'сумма должна быть положительной, до 6 знаков после точки',memo_too_long:'комментарий длиннее 24 байт',same_address:'адрес отправителя и получателя совпадают'}[e?.message]||'проверка сети, контракта или адреса не пройдена')+'.');}
    finally{paymentBusy=false;preview.disabled=false;}
   });
   send.addEventListener('click',async()=>{
    if(paymentBusy||attempt||!prepared)return;
    const p=prepared;invalidate();
    if(Date.now()/1000>=p.tx.validUntil||p.recipient!==field('recipient').value.trim()||p.amount!==field('amount').value.trim()||p.memo!==field('memo').value||p.owner!==verifiedOwner){paymentReport('Запрос изменён или истёк. Подготовьте перевод заново.');return;}
    paymentBusy=true;preview.disabled=true;
    try{
     assertKeeperAccount(ui?.connector.wallet,p.owner);
     paymentReport('Подтвердите сумму, получателя и комиссию непосредственно в Tonkeeper.');
     const result=await ui.sendTransaction(p.tx);
     paymentReport(result?.boc?'Tonkeeper вернул подписанное сообщение. Зачисление в сети ещё не проверено. Проверьте историю Tonkeeper перед повтором.':'Результат неизвестен. Проверьте историю Tonkeeper перед повтором.');
    }catch{paymentReport('Запрос отменён или результат неизвестен. Проверьте историю Tonkeeper перед повтором.');}
    finally{paymentBusy=false;preview.disabled=false;}
   });
  }

}
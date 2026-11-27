const $ = id => document.getElementById(id);
const format = (value, digits = 1) => Number.isFinite(value) ? Number(value.toFixed(digits)).toLocaleString('ko-KR') : '--';
function weatherLabel(code) {
  if (code == null) return ['--','☁'];
  if (code === 0) return ['맑음','☀'];
  if (code <= 2) return ['구름 조금','🌤'];
  if (code === 3) return ['흐림','☁'];
  if (code <= 48) return ['안개','🌫'];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['눈','❄'];
  if (code >= 95) return ['뇌우','⛈'];
  return ['비','🌧'];
}
async function request(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(15000)});
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
let selectionVersion = 0;
async function loadWeather(lat, lng, version = selectionVersion) {
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&hourly=temperature_2m,relative_humidity_2m,precipitation,surface_pressure,snow_depth,visibility,uv_index,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`;
  const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lng}&hourly=wave_height&timezone=auto&forecast_days=1`;
  $('refresh').disabled = false;
  $('status').textContent = '날씨 정보를 불러오는 중...';
  const now = new Date();
  const [weather, marine] = await Promise.allSettled([request(weatherUrl),request(marineUrl)]);
  if (version !== selectionVersion) return;
  const zone = weather.value?.timezone || marine.value?.timezone || 'UTC';
  function localHour(zone) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:00`;
  }
  const time = localHour(zone);
  $('date').textContent = new Intl.DateTimeFormat('ko-KR',{timeZone:zone,month:'long',day:'numeric',weekday:'long'}).format(now);
  let errors = [];
  if (weather.status === 'fulfilled') {
    const h = weather.value.hourly;
    const i = h.time.indexOf(time);
    const get = key => h[key]?.[i];
    $('temp').textContent = format(get('temperature_2m'))+'°';
    $('max').textContent = format(weather.value.daily.temperature_2m_max[0]);
    $('min').textContent = format(weather.value.daily.temperature_2m_min[0]);
    const [label, icon] = weatherLabel(get('weather_code'));
    $('condition').textContent = label; $('weatherIcon').textContent = icon;
    const humidity = get('relative_humidity_2m');
    $('humidity').textContent = format(humidity,0)+'%';
    $('humidityArc').style.strokeDasharray = `${Number.isFinite(humidity)?Math.max(0,Math.min(100,humidity)):0} 100`;
    const uv = get('uv_index');
    $('uv').textContent = format(uv);
    $('uvLabel').textContent = !Number.isFinite(uv)?'정보 없음':uv<3?'낮음':uv<6?'보통':uv<8?'높음':uv<11?'매우 높음':'위험';
    $('uvMarker').style.left = `${Number.isFinite(uv)?Math.min(100,Math.max(0,uv/11*100)):0}%`;
    $('rain').textContent = format(get('precipitation'))+' mm';
    $('pressure').textContent = format(get('surface_pressure'))+' hPa';
    const visibility = get('visibility');
    $('visibility').textContent = format(Number.isFinite(visibility)?visibility/1000:null)+' km';
    $('snow').textContent = format(get('snow_depth'),2)+' m';
    if(i<0) errors.push('현재 시간 데이터 없음');
  } else { errors.push('날씨 요청 실패'); console.error(weather.reason); }
  if(marine.status === 'fulfilled') {
    const h = marine.value.hourly;
    const value = h.wave_height[h.time.indexOf(localHour(marine.value.timezone || zone))];
    $('wave').textContent = Number.isFinite(value) ? format(value)+' m' : '해당 없음';
    $('waveNote').textContent = Number.isFinite(value) ? '인근 해양 격자 예보 · 현재 위치의 파도가 아님' : '이 위치의 해양 예보 없음';
  } else { $('wave').textContent = '정보 없음'; $('waveNote').textContent = '해양 예보를 불러오지 못했습니다'; console.error(marine.reason); }
  $('status').textContent = errors.length?errors.join(' · ')+' (이전 값이 남을 수 있습니다)':'현재 시간대 예보 기준';
  $('updated').textContent = (errors.length?'마지막 요청 ':'마지막 업데이트 ')+new Intl.DateTimeFormat('ko-KR',{timeZone:zone,hour:'2-digit',minute:'2-digit'}).format(now);
  $('refresh').disabled = false;
}
function resetWeather() {
  for (const id of ['temp','max','min','condition','humidity','uv','uvLabel','rain','pressure','visibility','snow','wave']) $(id).textContent = '--';
  $('weatherIcon').textContent = '☁';
  $('humidityArc').style.strokeDasharray = '0 100';
  $('uvMarker').style.left = '0%';
  $('waveNote').textContent = '해양 예보 확인 대기';
  $('updated').textContent = '업데이트 대기 중';
}
function locate() {
  const version = ++selectionVersion;
  closeSearch();
  resetWeather();
  $('refresh').disabled = true;
  $('locationName').textContent = '◎ 현재 위치 확인 중';
  $('status').textContent = '브라우저의 위치 접근을 허용해 주세요.';
  function fail(message) {
    if(version !== selectionVersion) return;
    $('locationName').textContent = '◎ 위치 확인 필요';
    $('status').textContent = message;
    $('refresh').disabled = false;
  }
  if (!window.isSecureContext || !navigator.geolocation) {
    fail('HTTPS 또는 localhost에서 접속해 주세요.'); return;
  }
  navigator.geolocation.getCurrentPosition(async ({coords}) => {
    if(version !== selectionVersion) return;
    $('locationName').textContent = '◎ 지역명 확인 중';
    resolveLocation(coords, version);
    $('locationName').title = `${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)}`;
    try { await loadWeather(coords.latitude, coords.longitude, version); }
    catch (error) { fail('날씨 정보를 처리하지 못했습니다. 다시 시도해 주세요.'); console.error(error); }
  }, error => fail(error.code === 1 ? '위치 권한이 거부되었습니다. 브라우저 설정에서 허용 후 위치 갱신을 눌러 주세요.' : '현재 위치를 확인하지 못했습니다. 위치 서비스를 켜고 다시 시도해 주세요.'), {enableHighAccuracy:true, timeout:15000, maximumAge:0});
}
const regions = {"서울특별시": "종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구", "경기도": "수원시 성남시 의정부시 안양시 부천시 광명시 평택시 동두천시 안산시 고양시 과천시 구리시 남양주시 오산시 시흥시 군포시 의왕시 하남시 용인시 파주시 이천시 안성시 김포시 화성시 광주시 양주시 포천시 여주시 연천군 가평군 양평군", "인천광역시": "중구 동구 미추홀구 연수구 남동구 부평구 계양구 서구 강화군 옹진군", "부산광역시": "중구 서구 동구 영도구 부산진구 동래구 남구 북구 해운대구 사하구 금정구 강서구 연제구 수영구 사상구 기장군", "대구광역시": "중구 동구 서구 남구 북구 수성구 달서구 달성군 군위군", "대전광역시": "동구 중구 서구 유성구 대덕구", "광주광역시": "동구 서구 남구 북구 광산구", "울산광역시": "중구 남구 동구 북구 울주군", "강원특별자치도": "춘천시 원주시 강릉시 동해시 태백시 속초시 삼척시 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 고성군 양양군", "충청북도": "청주시 충주시 제천시 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군", "충청남도": "천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 금산군 부여군 서천군 청양군 홍성군 예산군 태안군", "전북특별자치도": "전주시 군산시 익산시 정읍시 남원시 김제시 완주군 진안군 무주군 장수군 임실군 순창군 고창군 부안군", "전라남도": "목포시 여수시 순천시 나주시 광양시 담양군 곡성군 구례군 고흥군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군", "경상북도": "포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 의성군 청송군 영양군 영덕군 청도군 고령군 성주군 칠곡군 예천군 봉화군 울진군 울릉군", "경상남도": "창원시 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 의령군 함안군 창녕군 고성군 남해군 하동군 산청군 함양군 거창군 합천군", "제주특별자치도": "제주시 서귀포시", "세종특별자치시": ""};
const cities = Object.entries(regions).flatMap(([admin1,names])=>[{name:admin1,admin1},...names.split(' ').filter(Boolean).map(name=>({name,admin1}))]);
const aliases = {'경기도':'경기','강원특별자치도':'강원','전북특별자치도':'전북','전라남도':'전남','충청북도':'충북','충청남도':'충남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주'};
const compact = s=>s.replace(/\s/g,'');
const regionTerms = {
 '서울특별시':['서울','서울시'], '경기도':['경기'], '인천광역시':['인천','인천시'], '부산광역시':['부산','부산시'], '대구광역시':['대구','대구시'], '대전광역시':['대전','대전시'], '광주광역시':['광주','광주시'], '울산광역시':['울산','울산시'], '세종특별자치시':['세종','세종시'], '강원특별자치도':['강원','강원도'], '충청북도':['충북','충북도'], '충청남도':['충남','충남도'], '전북특별자치도':['전북','전북도','전라북도'], '전라남도':['전남','전남도'], '경상북도':['경북','경북도'], '경상남도':['경남','경남도'], '제주특별자치도':['제주','제주도']
};
const groupTerms = {'충청도':['충청북도','충청남도'],'충청':['충청북도','충청남도'],'전라도':['전북특별자치도','전라남도'],'전라':['전북특별자치도','전라남도'],'경상도':['경상북도','경상남도'],'경상':['경상북도','경상남도']};
function matchesCity(c,q){const n=compact(q);if(!n)return false;const top=c.name===c.admin1;const terms=[c.admin1,...(regionTerms[c.admin1]||[])];if(Object.hasOwn(groupTerms,n))return top&&groupTerms[n].includes(c.admin1);if(top)return terms.some(t=>compact(t).startsWith(n));const groups=Object.keys(groupTerms).filter(t=>groupTerms[t].includes(c.admin1));return [c.name,...[...terms,...groups].map(t=>t+c.name)].some(t=>compact(t).startsWith(n));}
const known = {'충청북도':[36.6357,127.4913],'충청남도':[36.6588,126.6728],'경상북도':[36.576,128.5056],'경상남도':[35.237,128.6924],'제주특별자치도':[33.4996,126.5312],'전북특별자치도':[35.8202,127.1089],'전라남도':[34.8161,126.4629],'강원특별자치도':[37.8854,127.7298],'경기도 군포시':[37.3616,126.9352],'전북특별자치도 군산시':[35.9677,126.7366],'대구광역시 군위군':[36.2429,128.5728]};
async function resolveLocation(coords,version){
  try {
    const d=await request('https://api.bigdatacloud.net/data/reverse-geocode-client?'+new URLSearchParams({latitude:coords.latitude,longitude:coords.longitude,localityLanguage:'ko'}));
    if(version!==selectionVersion)return;
    let label;
    if(d.countryCode==='KR'){
      const admin=Object.keys(regions).find(n=>n===d.principalSubdivision || aliases[n]===d.principalSubdivision);
      const candidates=[d.city,d.locality,...(d.localityInfo?.administrative||[]).map(x=>x.name)];
      const district=admin && regions[admin].split(' ').filter(Boolean).find(n=>candidates.includes(n));
      label=admin ? [admin,district].filter(Boolean).join(' ') : '국내 지역명 확인 불가';
      if(admin&&!district&&regions[admin]) label+=' (상세 지역 미확인)';
    }else{label=[...new Set([d.countryName,d.principalSubdivision,d.city||d.locality].filter(Boolean))].join(' ');}
    $('locationName').textContent='◎ '+(label||'지역명 확인 불가');
  }catch(e){if(version===selectionVersion)$('locationName').textContent='◎ 지역명 확인 불가';}
}
async function geo(name){const d=await request('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name,count:'100',language:'ko',countryCode:'KR'}));return (d.results||[]).filter(c=>c.country_code==='KR');}
let searchVersion=0, timer;
const dialog=$('searchDialog');
function closeSearch(){searchVersion++;clearTimeout(timer);if(dialog.open)dialog.close();}
function renderCities(list,label){
  $('searchLabel').textContent=list.length?`검색 결과 · ${list.length}개`:label;
  const results=$('cityResults');results.replaceChildren();results.scrollTop=0;
  const q=$('citySearch').value.trim();
  for(const city of list){
    const button=document.createElement('button');button.type='button';
    const pin=document.createElement('span');pin.className='result-pin';pin.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
    const copy=document.createElement('span');copy.className='result-copy';
    const name=document.createElement('span');name.className='result-name';
    const term=q.split(/\s+/).pop();const i=term?city.name.indexOf(term):-1;
    if(i>=0){const mark=document.createElement('mark');mark.textContent=term;name.append(city.name.slice(0,i),mark,city.name.slice(i+term.length));}else{name.textContent=city.name;}
    copy.append(name);if((city.admin1&&city.admin1!==city.name)||city.country){const sub=document.createElement('small');sub.textContent=[city.country_code!=='KR'?city.country:null,city.admin1].filter(Boolean).join(' · ');copy.append(sub);}
    const arrow=document.createElement('small');arrow.className='result-arrow';arrow.textContent='›';button.append(pin,copy,arrow);button.addEventListener('click',()=>selectCity(city));results.append(button);
  }
}
async function selectCity(city){const version=++selectionVersion;closeSearch();resetWeather();const label=[city.country_code&&city.country_code!=='KR'?city.country:null,city.admin1!==city.name?city.admin1:null,city.name].filter(Boolean).join(' ');$('locationName').textContent=label;$('locationName').title='';$('refresh').disabled=false;$('status').textContent='지역 좌표 확인 중…';try{let lat=city.latitude,lng=city.longitude;if(!Number.isFinite(lat)){const fixed=known[label];if(fixed){[lat,lng]=fixed;}else{const base=city.name.replace(/(특별자치도|특별자치시|광역시|특별시|시|군|구)$/,'');const candidates=[...await geo(city.name),...(base.length>=2?await geo(base):[])];const norm=x=>String(x||'').replace(/특별자치도|광역시|특별시|특별자치시|도$/g,'');const found=candidates.find(c=>norm(c.admin1)===norm(city.admin1)&&[c.name,c.admin2,c.admin3].some(n=>n===city.name||n===base));if(!found)throw Error('좌표 없음');lat=found.latitude;lng=found.longitude;}}if(version===selectionVersion)await loadWeather(lat,lng,version);}catch(error){if(version===selectionVersion)$('status').textContent='지역 좌표 또는 날씨를 확인하지 못했습니다. 다시 검색해 주세요.';}}
$('openSearch').addEventListener('click',()=>{$('citySearch').value='';renderCities([],'지역명을 입력해 주세요.');dialog.showModal();$('citySearch').focus();});
$('closeSearch').addEventListener('click',closeSearch);dialog.addEventListener('cancel',closeSearch);dialog.addEventListener('click',e=>{if(e.target===dialog)closeSearch();});
$('citySearch').addEventListener('input',()=>{clearTimeout(timer);const version=++searchVersion;const q=$('citySearch').value.trim();if(!q){renderCities([],'지역명을 입력해 주세요.');return;}const local=cities.filter(c=>matchesCity(c,q));renderCities(local,local.length?'검색 결과':q.length===1?'일치하는 등록 지역 없음':'검색 중…');if(q.length<2||Object.hasOwn(groupTerms,compact(q))||Object.values(regionTerms).some(ts=>ts.includes(compact(q))))return;timer=setTimeout(async()=>{try{const data=await request('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:q.split(/\s+/).pop(),count:'30',language:'ko'}));if(version!==searchVersion||!dialog.open)return;const remote=(data.results||[]).filter(c=>{if(c.country_code==='KR')return false;return compact(c.name||'').toLowerCase().startsWith(compact(q).toLowerCase());});const merged=[...local,...remote];renderCities(merged,merged.length?'검색 결과':'검색 결과가 없습니다.');}catch(e){if(version===searchVersion)renderCities(local,local.length?'등록 지역 검색 결과':'검색 실패 · 다시 시도해 주세요.');}},300);});
$('refresh').textContent='◎ 내 위치';$('refresh').addEventListener('click',locate);locate();

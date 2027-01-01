/* Board examination form, registration and admit-card workspace. */
window.createBoardExamWorkspace=function(api){
 const el=id=>document.getElementById(id), e=esc, root=document.createElement("div");
 root.id="xc-fillup";root.className="xc-pane hidden";
 root.innerHTML=`<style>
 #xc-fillup .board-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}
 #xc-fillup .board-panel{background:var(--card,#fff);border:1px solid #b9cddd;border-radius:10px;padding:14px;margin:10px 0}
 #xc-fillup label{display:grid;gap:4px;font-size:12px;font-weight:600}
 #xc-fillup input,#xc-fillup select,#xc-fillup textarea{min-width:0;width:100%}
 #xc-fillup input[type=checkbox]{width:auto}
 #xc-fillup .board-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
 #xc-fillup .board-table{overflow:auto}
 </style>
 <section class="board-panel"><h3>Board registration settings</h3>
 <div class="board-grid">
 <label>Arts / Science college code<input id="bcCollege" placeholder="NC11"></label>
 <label>Vocational college code<input id="bcVoc" placeholder="NC01"></label>
 <label>Admit centre prefix<input id="bcPrefix" placeholder="NC"></label><label>Board admit series prefix<input id="bcHscSeries" placeholder="Enter board series"></label>
 </div><div class="board-actions"><button class="btn btn-ok" id="bcSaveConfig">Save code settings</button></div></section>
 <section class="board-panel"><h3>Student Form Fill-up</h3>
 <p>Filter students by session, class and stream. Open a student to review details and subjects.</p>
 <div class="board-grid">
 <label>Admission session<select id="bcSessionFilter"></select></label>
 <label>Class<select id="bcClassFilter"></select></label>
 <label>Stream<select id="bcStream"><option>Arts</option><option>Science</option><option>Vocational</option></select></label>
 <label>Student type<select id="bcType"><option>Regular</option><option>Ex-Regular</option></select></label>
 <label>Search student<input id="bcSearch" placeholder="Name / roll / admission"></label>
 </div>
 <div class="board-actions"><button class="btn btn-ok" id="bcBulk">Bulk form fill-up</button><button class="btn btn-out" id="bcManual">Manual form</button></div>
 <p id="bcCandidateCount"></p>
 <div class="board-table" style="max-height:450px"><table><thead><tr><th><input type="checkbox" id="bcAll" aria-label="Select available students"></th><th>Roll</th><th>Student</th><th>Class / Stream</th><th>Session</th><th>Status</th><th>Action</th></tr></thead><tbody id="bcCandidates"></tbody></table></div>
 <p id="bcMessage" role="status"></p>
 </section>
 <dialog id="bcDialog" style="width:min(850px,94vw);max-height:88vh;overflow:auto;border:1px solid #b9cddd;border-radius:12px;background:var(--card,#fff);color:var(--text,#172b42);padding:18px">
 <h3 id="bcDialogTitle">Student form fill-up</h3>
  <form id="bcForm"><div class="board-grid" style="margin-top:12px">
 <label>Admission / unique record no *<input id="bcAdm" required></label>
 <label>Student name *<input id="bcName" required></label>
 <label>Roll number *<input id="bcRoll" required></label>
 <label>Admission session year (YY)<input id="bcYear" maxlength="2" pattern="[0-9]{2}" required></label>
 <label>Registration no *<input id="bcReg" required></label>
 <label>Father name<input id="bcFather"></label><label>Mother name<input id="bcMother"></label>
 <label>Date of birth<input id="bcDob" type="date"></label>
 <label>Class<input id="bcClass"></label><label>Section<input id="bcSection"></label>
 <label>PEN No<input id="bcPen"></label><label>Mobile<input id="bcMobile"></label>
 <label>Gender<select id="bcGender"><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option></select></label>
 <label>Category<input id="bcCategory"></label>
 <label>Base fee<input id="bcFee" type="number" min="0" value="0"></label>
 <label>Practical fee<input id="bcPrac" type="number" min="0" value="0"></label>
 <label>Late fine<input id="bcLate" type="number" min="0" value="0"></label>
 <label style="grid-column:1/-1">Assigned subjects</label>
 <div id="bcSubjectChoices" style="grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap"></div>
 <label style="grid-column:1/-1">Subjects (one per line, editable)<textarea id="bcSubjects" rows="3" required></textarea></label>
 <label>Eligibility<select id="bcElig"><option>Eligible</option><option>Hold</option><option>Not Eligible</option></select></label>
 </div><div class="board-actions"><button type="submit" class="btn btn-ok">Save form</button><button type="button" class="btn btn-out" id="bcCloseForm">Cancel</button></div></form>

 <p id="bcFormMessage" role="status"></p></dialog>
 <dialog id="bcBulkDialog" style="width:min(650px,94vw);max-height:85vh;overflow:auto;border:1px solid #b9cddd;border-radius:12px;padding:18px;background:var(--card,#fff);color:var(--text,#172b42)">
 <h3>Review bulk form fill-up</h3><div id="bcBulkReview"></div><p id="bcBulkMessage" role="status"></p>
 <div class="board-actions"><button class="btn btn-ok" id="bcBulkConfirm">Submit eligible forms</button><button class="btn btn-out" id="bcBulkClose">Cancel</button></div></dialog>
 <section class="board-panel"><h3>Saved forms & admit cards</h3>
 <div class="board-actions"><button class="btn btn-ok" id="bcGenerate">Generate admit numbers for selected</button><button class="btn btn-out" id="bcPrint">Print selected admit cards</button></div>
 <div class="board-table"><table><thead><tr><th>Select</th><th>Roll</th><th>Student</th><th>Registration</th><th>Admit no.</th><th>Actions</th></tr></thead><tbody id="bcRows"></tbody></table></div></section>
 <section class="board-panel"><h3>Exam setup & subject schedules</h3><p>Select a saved schedule to open room planning, Roll Chart and Proforma III.</p>
 <div class="board-table"><table><thead><tr><th>Date</th><th>Stream</th><th>Subject</th><th>Time</th><th>Prepare</th></tr></thead><tbody id="bcPapers"></tbody></table></div>
 <button class="btn btn-out" id="bcSchedule">Open exam schedule editor</button></section>`;
 el("xcWorkspace").append(root);
 const v=id=>el(id).value.trim(),key=x=>String(x||"").trim().toLowerCase();
 let editing="",lastExam="",selected=new Set(),batchSelected=new Set(),candidates=[],bulkPayload=[];
 const formMessage=t=>el("bcFormMessage").textContent=t;
 const forms=()=> (DB.exam_forms||[]).filter(f=>f["Exam ID"]===api.exam()?.["Exam ID"]&&f.Stream===v("bcStream")&&f["Student Type"]===v("bcType"));
 const cfg=()=>{
   const x=api.exam(),m=x?api.meta(x["Exam ID"]):{};
   return {college:m.boardCollege||"NC11",voc:m.boardVoc||"NC01",prefix:m.boardPrefix||"NC",hsc:m.boardHscSeries||""};
 };
 const message=t=>el("bcMessage").textContent=t;
 const dateInput=v=>{const t=String(v||"");if(/^\d{4}-\d{2}-\d{2}/.test(t))return t.slice(0,10);const m=t.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);return m?m[3]+"-"+m[2]+"-"+m[1]:"";};
 const parseSubs=f=>{try{return JSON.parse(f["Subjects JSON"]||"[]");}catch(_){return [];}};
 function reg(){
   const roll=v("bcRoll"),m=roll.match(/(?:IA|IS|IV)(\d{2})-(\d+)$/i),n=roll.match(/(\d+)$/);
   const yr=v("bcYear"),num=m?m[2]:n?.[1];
   if(!yr||!num)return "";
   const c=cfg(),stream=v("bcStream"),code=stream==="Vocational"?c.voc:c.college;
   if(stream==="General")return "";
   return code+({Arts:"A",Science:"S",Vocational:"V"}[stream]||"")+yr+String(Number(num)).padStart(3,"0");
 }
 const studentKey=s=>String(s["Admission No"]||"").trim().toLowerCase();
 function savedFor(s){return (DB.exam_forms||[]).find(f=>f["Exam ID"]===api.exam()?.["Exam ID"]&&key(f["Admission No"])===studentKey(s));}
 function filterOptions(){
   const x=api.exam();if(!x)return;
   const sessions=[...new Set([x["Academic Session"],...(DB.sessions||[]),...(DB.students||[]).map(stuSess)].filter(Boolean))];
   const classes=[...new Set((DB.students||[]).map(s=>s.Class).filter(Boolean))].sort();
   el("bcSessionFilter").innerHTML=sessions.map(t=>'<option value="'+e(t)+'">'+e(t)+'</option>').join("");
   el("bcSessionFilter").value=x["Academic Session"];
   el("bcClassFilter").innerHTML='<option value="">All classes</option>'+classes.map(t=>'<option value="'+e(t)+'">'+e(t)+'</option>').join("");
   el("bcClassFilter").value=["All Classes","All",""].includes(x["Target Class"]||"")?"":x["Target Class"];
 }
 function studentOptions(){
   const x=api.exam();if(!x)return;
   const sess=v("bcSessionFilter"),cls=v("bcClassFilter"),stream=v("bcStream"),q=key(v("bcSearch"));
   candidates=(DB.students||[]).filter(s=>studentKey(s)&&key(stuStream(s))===key(stream)&&
     (!sess||normSess(stuSess(s))===normSess(sess))&&(!cls||key(s.Class)===key(cls))&&
     (!q||[s["Student Name"],s["Roll No"],s["Admission No"]].some(t=>key(t).includes(q))));
   const available=new Set(candidates.filter(s=>!savedFor(s)).map(studentKey));
   batchSelected=new Set([...batchSelected].filter(k=>available.has(k)));
   el("bcCandidates").innerHTML=candidates.map((s,i)=>{
     const k=studentKey(s),f=savedFor(s);
     return `<tr><td><input type="checkbox" data-bc-batch="${i}" ${f?"disabled":""} ${batchSelected.has(k)?"checked":""}></td>
       <td>${e(s["Roll No"]||"—")}</td><td><b>${e(s["Student Name"])}</b><br><small>${e(s["Admission No"])}</small></td>
       <td>${e(s.Class)} · ${e(stuStream(s))}</td><td>${e(stuSess(s))}</td><td>${f?"Form saved":"Pending"}</td>
       <td><button type="button" class="btn btn-sm" data-bc-open="${i}">${f?"Edit form":"Form Fill-up"}</button></td></tr>`;
   }).join("")||'<tr><td colspan="7">No students match these filters.</td></tr>';
   el("bcCandidateCount").textContent=candidates.length+" students · "+batchSelected.size+" selected";
   el("bcAll").checked=available.size>0&&batchSelected.size===available.size;
   el("bcAll").disabled=!available.size;
   el("bcBulk").disabled=!batchSelected.size;
 }
 function subjectChoices(){
   const cls=key(v("bcClass")),stream=key(v("bcStream"));
   const chosen=new Set(v("bcSubjects").split(/[\n,]+/).map(t=>key(t)).filter(Boolean));
   const names=new Map();
   (DB.subjects||[]).filter(a=>(!cls||["all","all classes","",cls].includes(key(a.Class)))&&
     ["","all",stream].includes(key(a.Stream))).forEach(a=>names.set(key(a["Subject Name"]),a["Subject Name"]));
   v("bcSubjects").split(/[\n,]+/).map(t=>t.trim()).filter(Boolean).forEach(n=>names.set(key(n),n));
   el("bcSubjectChoices").innerHTML=[...names.values()].map(n=>`<label style="display:flex;align-items:center;gap:5px;border:1px solid #b9cddd;border-radius:6px;padding:6px"><input type="checkbox" data-bc-sub="${e(n)}" ${chosen.has(key(n))?"checked":""}>${e(n)}</label>`).join("")||"<small>No subject master entries. Enter subjects below.</small>";
 }
 function openStudent(s){
   clear();
   const f=s?savedFor(s):null;
   if(f)loadSaved(f);
   else if(s)loadStudent(s);
   el("bcAdm").disabled=Boolean(f);
   el("bcDialogTitle").textContent=f?"Edit saved form":s?"Form Fill-up · "+s["Student Name"]:"Manual form fill-up";
   formMessage("");subjectChoices();el("bcDialog").showModal();
 }
 function loadStudent(s){
   if(!s)return;
   const map={bcAdm:"Admission No",bcName:"Student Name",bcRoll:"Roll No",bcFather:"Father Name",bcMother:"Mother Name",bcDob:"DOB",bcClass:"Class",bcSection:"Section",bcPen:"PEN No",bcMobile:"Mobile No",bcGender:"Gender",bcCategory:"Category"};
   Object.entries(map).forEach(([id,k])=>el(id).value=id==="bcDob"?dateInput(s[k]):s[k]||"");
   const m=String(s["Roll No"]||"").match(/(?:IA|IS|IV)(\d{2})-/i);
   el("bcYear").value=m?m[1]:String(stuSess(s)||api.exam()?.["Academic Session"]||"").slice(2,4);
   const subs=getAssignedSubsForStudent(s)||[];el("bcSubjects").value=subs.map(a=>a["Subject Name"]).join("\n");
   el("bcReg").value=reg();
 }
 function clear(){
   editing="";el("bcForm").reset();el("bcAdm").disabled=false;
   const x=api.exam();el("bcFee").value=x?.[v("bcType")==="Regular"?"Regular Fee":"Ex-Regular Fee"]||0;
   el("bcPrac").value=x?.["Practical Fee"]||0;
   el("bcClass").value=api.exam()?.["Target Class"]==="All Classes"?"":api.exam()?.["Target Class"]||"";
   el("bcYear").value=String(api.exam()?.["Academic Session"]||"").slice(2,4);message("");
 }
 function draw(){
   const list=forms().sort((a,b)=>String(a["Roll No"]).localeCompare(String(b["Roll No"]),undefined,{numeric:true}));
   el("bcRows").innerHTML=list.map(f=>`<tr><td><input type="checkbox" data-bc-select="${e(f["Form No"])}" ${selected.has(f["Form No"])?"checked":""}></td><td>${e(f["Roll No"])}</td><td>${e(f["Student Name"])}</td><td>${e(f["Registration No"]||"—")}</td><td>${e(f["Admit Card No"]||"—")}</td><td><button class="btn btn-sm" data-bc-edit="${e(f["Form No"])}">Edit</button> <button class="btn btn-out btn-sm" data-bc-manual="${e(f["Form No"])}">Assign no.</button> <button class="btn btn-out btn-sm" data-bc-print="${e(f["Form No"])}" ${f["Admit Card No"]?"":"disabled"}>Print</button></td></tr>`).join("")||'<tr><td colspan="6">No saved forms for this stream and type.</td></tr>';
   const x=api.exam();el("bcPapers").innerHTML=(DB.exam_schedules||[]).filter(p=>p["Exam ID"]===x?.["Exam ID"]&&p.Stream===v("bcStream")).map(p=>`<tr><td>${e(p["Exam Date"])}</td><td>${e(p.Stream)}</td><td>${e(p["Subject Name"])}</td><td>${e(p["Shift/Time"])}</td><td><button class="btn btn-sm" data-bc-paper="${e(p["Schedule ID"])}">Prepare exam</button></td></tr>`).join("")||'<tr><td colspan="5">No schedules saved for this stream.</td></tr>';
 }
 function refresh(){
   const x=api.exam();if(!x)return;
   if(lastExam!==x["Exam ID"]){
     lastExam=x["Exam ID"];selected.clear();
     const streams=api.mode()==="CHSE Exam"?["Arts","Science","Vocational"]:["General"];
     el("bcStream").innerHTML=streams.map(t=>'<option>'+e(t)+'</option>').join("");
     clear();batchSelected.clear();filterOptions();el("bcSessionFilter").dataset.exam=x["Exam ID"];
     const c=cfg();el("bcCollege").value=c.college;el("bcVoc").value=c.voc;el("bcPrefix").value=c.prefix;el("bcHscSeries").value=c.hsc;
   }
   if(!el("bcSessionFilter").options.length || el("bcSessionFilter").dataset.exam!==x["Exam ID"]){
     filterOptions();el("bcSessionFilter").dataset.exam=x["Exam ID"];
   }
   studentOptions();draw();
 }
 ["bcStream","bcType","bcSessionFilter","bcClassFilter"].forEach(id=>el(id).onchange=()=>{selected.clear();batchSelected.clear();studentOptions();draw();});
 el("bcSearch").oninput=studentOptions;
 el("bcCandidates").onchange=ev=>{
   const c=ev.target;if(c.dataset.bcBatch===undefined)return;
   const k=studentKey(candidates[Number(c.dataset.bcBatch)]);
   if(c.checked)batchSelected.add(k);else batchSelected.delete(k);studentOptions();
 };
 el("bcAll").onchange=ev=>{batchSelected=ev.target.checked?new Set(candidates.filter(s=>!savedFor(s)).map(studentKey)):new Set();studentOptions();};
 el("bcCandidates").onclick=ev=>{const b=ev.target.closest("[data-bc-open]");if(b)openStudent(candidates[Number(b.dataset.bcOpen)]);};
 el("bcManual").onclick=()=>openStudent(null);
 el("bcCloseForm").onclick=()=>el("bcDialog").close();
 el("bcSubjectChoices").onchange=ev=>{
   const c=ev.target;if(!c.dataset.bcSub)return;
   const subs=new Set(v("bcSubjects").split(/[\n,]+/).map(t=>t.trim()).filter(Boolean));
   if(c.checked)subs.add(c.dataset.bcSub);else for(const n of subs)if(key(n)===key(c.dataset.bcSub))subs.delete(n);
   el("bcSubjects").value=[...subs].join("\n");
 };
 el("bcSubjects").onchange=subjectChoices;
 ["bcRoll","bcYear"].forEach(id=>el(id).oninput=()=>el("bcReg").value=reg());

 el("bcSaveConfig").onclick=async()=>{
   const x=api.exam();if(!x)return;
   const college=v("bcCollege").toUpperCase(),voc=v("bcVoc").toUpperCase(),prefix=v("bcPrefix").toUpperCase();
   const hsc=v("bcHscSeries").toUpperCase();
   if((hsc&&!/^[A-Z0-9]+$/.test(hsc))||![college,voc,prefix].every(t=>/^[A-Z0-9]+$/.test(t)))return message("Enter valid college and centre codes.");
   try{const m=api.meta(x["Exam ID"]);await api.work("setup",x["Exam ID"],{...m,boardCollege:college,boardVoc:voc,boardPrefix:prefix,boardHscSeries:hsc},m.id||"");await api.refreshData();message("Code settings saved.");}catch(err){message(err.message);}
 };
 function formPayload(){
   const x=api.exam();if(!x)throw new Error("Select examination.");
   const subs=[...new Set(v("bcSubjects").split(/[\n,]+/).map(t=>t.trim()).filter(Boolean))].map(n=>{
     const m=(DB.subjects||[]).find(a=>key(a["Subject Name"])===key(n)&&["", "all",key(v("bcStream"))].includes(key(a.Stream))&&
       ["","all","all classes",key(v("bcClass"))].includes(key(a.Class)));
     const old=(DB.exam_forms||[]).find(f=>f["Form No"]===editing);
     const previous=old?parseSubs(old).find(a=>key(a.subject_name||a["Subject Name"])===key(n)):null;
     return {subject_name:n,subject_code:m?.["Subject Code"]||previous?.subject_code||previous?.["Subject Code"]||""};
   });
   if(!subs.length)throw new Error("Enter subjects.");
   const old=(DB.exam_forms||[]).find(f=>f["Form No"]===editing);
   const payload={form_no:editing||undefined,exam_id:x["Exam ID"],exam_category:x["Exam Category"],exam_name:x["Exam Name"],academic_session:x["Academic Session"],student_type:v("bcType"),stream:v("bcStream"),admission_no:v("bcAdm"),student_name:v("bcName"),roll_no:v("bcRoll"),registration_no:v("bcReg"),admit_card_no:old?.["Admit Card No"]||"",father_name:v("bcFather"),mother_name:v("bcMother"),dob:v("bcDob"),class_name:v("bcClass"),section:v("bcSection"),pen_no:v("bcPen"),mobile_no:v("bcMobile"),subjects:subs,gender:v("bcGender"),category:v("bcCategory"),base_fee:Number(v("bcFee")),practical_fee:Number(v("bcPrac")),late_fine:Number(v("bcLate")),payment_status:old?.["Payment Status"]||"Pending",eligibility_status:v("bcElig")};
   return payload;
 }
 el("bcForm").onsubmit=async ev=>{
   ev.preventDefault();const submit=el("bcForm").querySelector('[type="submit"]');submit.disabled=true;
   try{await api.post("save_exam_form",{form:formPayload()});el("bcDialog").close();clear();await api.refreshData();message("Form submitted successfully.");}
   catch(err){formMessage(err.message);}finally{submit.disabled=false;}
 };
 function bulkFor(s){
   const x=api.exam(),stream=v("bcStream"),roll=String(s["Roll No"]||""),
     match=roll.match(/(?:IA|IS|IV)(\d{2})-(\d+)$/i),num=match?.[2]||roll.match(/(\d+)$/)?.[1],
     yr=match?.[1]||String(stuSess(s)).slice(2,4),c=cfg();
   const reg=stream==="General"?"":(stream==="Vocational"?c.voc:c.college)+({Arts:"A",Science:"S",Vocational:"V"}[stream]||"")+yr+String(Number(num)).padStart(3,"0");
   const subs=(getAssignedSubsForStudent(s)||[]).map(a=>({subject_name:a["Subject Name"]||a.subject_name,subject_code:a["Subject Code"]||a.subject_code||""})).filter(a=>a.subject_name);
   if(!num||!yr||!reg||!subs.length||!s["Student Name"])return null;
   return {exam_id:x["Exam ID"],exam_category:x["Exam Category"],exam_name:x["Exam Name"],academic_session:x["Academic Session"],
     student_type:v("bcType"),stream,admission_no:s["Admission No"],student_name:s["Student Name"],roll_no:roll,registration_no:reg,
     father_name:s["Father Name"]||"",mother_name:s["Mother Name"]||"",dob:dateInput(s.DOB),class_name:s.Class,section:s.Section||"",
     pen_no:s["PEN No"]||"",mobile_no:s["Mobile No"]||"",gender:s.Gender||"",category:s.Category||"",
     subjects:subs,base_fee:Number(x[v("bcType")==="Regular"?"Regular Fee":"Ex-Regular Fee"]||0),
     practical_fee:Number(x["Practical Fee"]||0),late_fine:Number(x["Late Fine"]||0),eligibility_status:"Eligible"};
 }
 el("bcBulk").onclick=()=>{
   const chosen=candidates.filter(s=>batchSelected.has(studentKey(s)));
   const review=chosen.map(s=>({s,p:bulkFor(s)}));bulkPayload=review.filter(r=>r.p).map(r=>r.p);
   el("bcBulkReview").innerHTML="<p>Review before submitting. Students without subjects or a usable registration number need individual fill-up.</p>"+
     review.map(r=>`<div style="padding:6px;border-bottom:1px solid #b9cddd">${e(r.s["Student Name"])} · ${r.p?"Ready":"Needs individual form"}</div>`).join("");
   el("bcBulkMessage").textContent=bulkPayload.length+" ready of "+chosen.length+" selected.";
   el("bcBulkConfirm").disabled=!bulkPayload.length;el("bcBulkDialog").showModal();
 };
 el("bcBulkClose").onclick=()=>el("bcBulkDialog").close();
 el("bcBulkConfirm").onclick=async()=>{
   const b=el("bcBulkConfirm");b.disabled=true;
   try{const r=await api.post("bulk_save_exam_forms",{forms:bulkPayload});el("bcBulkDialog").close();batchSelected.clear();
     await api.refreshData();message(r.added+" forms submitted, "+r.skipped+" already saved.");}
   catch(err){el("bcBulkMessage").textContent=err.message;b.disabled=false;}
 };
 el("bcRows").onchange=ev=>{const n=ev.target.dataset.bcSelect;if(n){if(ev.target.checked)selected.add(n);else selected.delete(n);}};
 async function assign(nos,manual=""){
   if(!nos.length)return message("Select saved forms first.");
   try{const r=await api.post("assign_board_admit",{exam_id:api.exam()["Exam ID"],stream:v("bcStream"),student_type:v("bcType"),centre_prefix:v("bcPrefix"),series_prefix:v("bcHscSeries"),form_nos:nos,manual_no:manual});
     selected.clear();await api.refreshData();message(r.assigned+" admit number(s) assigned.");}catch(err){message(err.message);}
 }
 el("bcGenerate").onclick=()=>assign([...selected]);
 el("bcRows").onclick=ev=>{
   const b=ev.target.closest("button");if(!b)return;
   const f=(DB.exam_forms||[]).find(a=>a["Form No"]===(b.dataset.bcEdit||b.dataset.bcManual||b.dataset.bcPrint));if(!f)return;
   if(b.dataset.bcPrint)return printAdmitCardByNo(f["Form No"]);
   if(b.dataset.bcManual){const n=prompt("Enter admit card number",f["Admit Card No"]||"");if(n)assign([f["Form No"]],n);return;}
   openStudent({"Admission No":f["Admission No"]});
 };
 function loadSaved(f){
   editing=f["Form No"];el("bcAdm").disabled=true;
   el("bcFee").value=f["Base Fee"]||0;el("bcPrac").value=f["Practical Fee"]||0;el("bcLate").value=f["Late Fine"]||0;
   const map={bcAdm:"Admission No",bcName:"Student Name",bcRoll:"Roll No",bcReg:"Registration No",bcFather:"Father Name",bcMother:"Mother Name",bcDob:"DOB",bcClass:"Class",bcSection:"Section",bcPen:"PEN No",bcMobile:"Mobile No",bcGender:"Gender",bcCategory:"Category",bcElig:"Eligibility Status"};
   Object.entries(map).forEach(([id,k])=>el(id).value=id==="bcDob"?dateInput(f[k]):f[k]||"");
   el("bcYear").value=String(f["Roll No"]||"").match(/(?:IA|IS|IV)(\d{2})-/i)?.[1]||String(api.exam()["Academic Session"]).slice(2,4);
   el("bcSubjects").value=parseSubs(f).map(a=>a.subject_name||a["Subject Name"]).join("\n");formMessage("");
 }
 el("bcPrint").onclick=()=>{
   const list=forms().filter(f=>selected.has(f["Form No"])&&f["Admit Card No"]);
   if(!list.length)return message("Select forms with assigned admit numbers.");
   const w=window.open("","_blank");if(!w)return message("Allow print windows.");
   w.document.write('<!doctype html><html><body>'+list.map(buildAdmitCardBlockHtml).join("")+'</body></html>');w.document.close();w.focus();w.print();
 };
 el("bcPapers").onclick=ev=>{const b=ev.target.closest("[data-bc-paper]");if(b)api.prepare(b.dataset.bcPaper,v("bcType"));};
 el("bcSchedule").onclick=()=>{api.schedule();};
 return {refresh};
};

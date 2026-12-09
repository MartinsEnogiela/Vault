'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Activity, ArrowDownRight, ArrowRight, AudioLines, BookOpen, Bookmark, CalendarDays, CheckCircle2, ChevronDown, CircleHelp, Clock3, Compass, FileText, GraduationCap, HeartPulse, Home, Layers3, Library, Menu, Mic, MoreHorizontal, Moon, Plus, Search, Settings2, ShieldCheck, Sparkles, Sun, Users, X, Pencil } from 'lucide-react';
import type { Section } from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { CollectionsView } from '@/components/learning-resources/collections-view';

const nav: {name:Section; icon:typeof Home}[] = [{name:'Home',icon:Home},{name:'Learn',icon:BookOpen},{name:'Groups',icon:Users},{name:'Schedule',icon:CalendarDays},{name:'Profile',icon:GraduationCap}];
const courses = [
 {name:'Anatomy',stage:'Preclinicals',topics:'12 topics',progress:68,color:'lilac',icon:'Ã¢Å“Â³'},
 {name:'Physiology',stage:'Preclinicals',topics:'10 topics',progress:42,color:'mint',icon:'Ã¢â€”â€°'},
 {name:'Biochemistry',stage:'Preclinicals',topics:'9 topics',progress:24,color:'peach',icon:'Ã¢â€”Ë†'},
];
type ClinicalCourse = {id:string; name:string; detail:string; archived:boolean};
const initialClinicalCourses: ClinicalCourse[] = [
 {id:'medicine',name:'Medicine',detail:'Clinical assessment, diagnosis and patient management',archived:false},
 {id:'surgery',name:'Surgery',detail:'Surgical principles, patient care and procedures',archived:false},
 {id:'paediatrics',name:'Paediatrics',detail:'Health and disease across infancy and childhood',archived:false},
 {id:'obgyn',name:'Obstetrics & Gynaecology',detail:'Pregnancy, childbirth and reproductive health',archived:false},
 {id:'psychiatry',name:'Psychiatry',detail:'Mental health assessment and care',archived:false},
 {id:'community-medicine',name:'Community Medicine',detail:'Population health, prevention and public health',archived:false},
];
type LocalGroup = {id:string; name:string; description:string; learningStage:LearningStage; courses:string[]; visibility:'private'|'discoverable'; createdAt:string; members:string[]; managerId:string; managerIds:string[]};
type LocalActivity = {id:string; ownerId:string; groupId:string; ownerType?:'group'|'personal'; learningStage?:LearningStage; title:string; description:string; format:string; course:string; scheduledAt:string; closesAt?:string; resultsReleasedAt?:string; createdAt:string; duration:number; access:'group_only'|'share_link'|'vault_discovery'; status:'draft'|'published'; assessmentPublished?:boolean; shareCode?:string; questionCount:number; attempts:number|'unlimited'; shuffle:boolean; feedback:'after_each'|'after_submission'|'never'};
type VaultNotification = {
 id:string;
 recipient_id:string;
 actor_id:string;
 group_id:string;
 activity_id:string;
 event_type:'new_group_activity'|'new_group_assessment';
 title:string;
 body:string;
 created_at:string;
 read_at:string|null;
};
type ActivitySort = 'upcoming'|'recently_created'|'oldest_created'|'latest_scheduled';
const sortActivities=(activities:LocalActivity[],sort:ActivitySort)=>{
 const now=Date.now();
 return [...activities].sort((a,b)=>{
  const aScheduled=new Date(a.scheduledAt).getTime();
  const bScheduled=new Date(b.scheduledAt).getTime();
  const aCreated=new Date(a.createdAt||a.scheduledAt).getTime();
  const bCreated=new Date(b.createdAt||b.scheduledAt).getTime();
  if(sort==='recently_created')return bCreated-aCreated;
  if(sort==='oldest_created')return aCreated-bCreated;
  if(sort==='latest_scheduled')return bScheduled-aScheduled;
  const aUpcoming=aScheduled>=now;
  const bUpcoming=bScheduled>=now;
  if(aUpcoming!==bUpcoming)return aUpcoming?-1:1;
  return aUpcoming?aScheduled-bScheduled:bScheduled-aScheduled;
 });
};
type LocalMCQ = {id:string; activityId:string; createdBy?:string; prompt:string; options:string[]; correctIndex?:number; correctIndices?:number[]; kind?:'single'|'multiple'|'true_false'|'matching'|'fill_blank'|'practical'|'image_identification'; stationTitle?:string; stationInstructions?:string; stationDuration?:number; checklistItems?:string[]; imageData?:string; imagePath?:string; matchingPairs?:{left:string;right:string}[]; matchingLeft?:string[]; matchingChoices?:string[]; correctText?:string; explanation?:string; points:number; topic?:string; difficulty?:'Easy'|'Moderate'|'Difficult'; createdAt:string};
type LocalAssessmentParticipant = {activityId:string; userId:string; displayName:string; status:string; attemptCount:number; requiredAttempts:number|null; completedAt?:string};
type LocalMCQAttempt = {id:string; activityId:string; userId?:string; submittedAt:string; startedAt?:string; elapsedSeconds?:number; durationSeconds?:number; questionOrder?:string[]; answers:Record<string,number|number[]|string>; score:number; total:number};
const groupInitials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()||'').join('');
type LearningStage = 'Preclinicals' | 'Clinicals';
type VaultEvent = {id:string; title:string; date:string; start:string; end:string; category:'Study'|'Lecture'|'Practical'|'Exam'|'Clinical'|'Personal'|'Group'; location:string; notes:string; recurrence:'none'|'weekly'; reminderMinutes?:number|number[]};
const localDateKey=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const monthLabel=(date:Date)=>date.toLocaleDateString(undefined,{month:'long',year:'numeric'});
const supportedAssessmentFormats=['MCQ','Multiple response','True/false','Matching','Fill in the gap','Short OSCE','Long OSCE','Steeplechase','Image identification','Practical checklist'];
const questionKindForActivity=(format:string):'single'|'multiple'|'true_false'|'matching'|'fill_blank'|'practical'|'image_identification'=>format==='Matching'?'matching':format==='Fill in the gap'?'fill_blank':format==='Multiple response'?'multiple':format==='True/false'?'true_false':format==='Image identification'?'image_identification':['Short OSCE','Long OSCE','Steeplechase','Practical checklist'].includes(format)?'practical':'single';
const localAnswerIsCorrect=(question:LocalMCQ,answer:number|number[]|string|undefined)=>{if(question.kind==='practical'){const criteria=(question.checklistItems||[]).filter(Boolean);if(criteria.length===0)return answer==='completed';const selected=Array.isArray(answer)?answer:[];return selected.length===criteria.length;}if(question.kind==='image_identification'||question.kind==='fill_blank')return typeof answer==='string'&&!!question.correctText&&answer.trim().toLocaleLowerCase()===question.correctText.trim().toLocaleLowerCase();if(question.kind==='matching'){const expected=(question.matchingPairs||[]).map((_,i)=>i);return Array.isArray(answer)&&answer.length===expected.length&&expected.every((v,i)=>answer[i]===v);}const expected=(question.correctIndices||[question.correctIndex]).filter((v):v is number=>typeof v==='number');const actual=Array.isArray(answer)?answer:[answer].filter((v):v is number=>typeof v==='number');return actual.length===expected.length&&expected.every(v=>actual.includes(v));};
const localQuestionScore=(question:LocalMCQ,answer:number|number[]|string|undefined)=>question.kind==='practical'?(question.checklistItems||[]).filter(Boolean).length===0?(answer==='completed'?question.points:0):question.points*((Array.isArray(answer)?answer.length:0)/(question.checklistItems||[]).filter(Boolean).length):(localAnswerIsCorrect(question,answer)?question.points:0);
type ActivityCompletionFilter = 'all'|'todo'|'done';
const hasValidAssessmentAnswer=(question:LocalMCQ,answer:number|number[]|string|undefined)=>{
 if(question.kind==='practical'){
  const criteria=(question.checklistItems||[]).filter(Boolean);
  if(criteria.length===0)return answer==='completed';
  return Array.isArray(answer)&&criteria.every((_,index)=>answer.includes(index));
 }
 if(question.kind==='fill_blank'||question.kind==='image_identification')
  return typeof answer==='string'&&answer.trim().length>0;
 if(question.kind==='matching'){
  const left=question.matchingLeft||[];
  const choices=question.matchingChoices||[];
  return left.length>0&&choices.length===left.length&&Array.isArray(answer)&&answer.length===left.length&&
   answer.every(value=>Number.isInteger(value)&&value>=0&&value<choices.length)&&
   new Set(answer).size===answer.length;
 }
 if(question.kind==='multiple')
  return Array.isArray(answer)&&answer.length>0&&
   answer.every(value=>Number.isInteger(value)&&value>=0&&value<question.options.length);
 return typeof answer==='number'&&Number.isInteger(answer)&&answer>=0&&answer<question.options.length;
};
const activityIsCompleted=(activity:LocalActivity,questions:LocalMCQ[],attempts:LocalMCQAttempt[])=>{
 const activityQuestions=questions.filter(q=>q.activityId===activity.id);
 if(activityQuestions.length===0)return false;
 return attempts.some(attempt=>{
  if(attempt.activityId!==activity.id)return false;
  const answeredOrder=attempt.questionOrder?.length?attempt.questionOrder:Object.keys(attempt.answers||{});
  const questionIds=activityQuestions.map(q=>q.id);
  if(answeredOrder.length!==questionIds.length||new Set(answeredOrder).size!==questionIds.length)return false;
  if(!questionIds.every(id=>answeredOrder.includes(id)))return false;
  return activityQuestions.every(q=>hasValidAssessmentAnswer(q,attempt.answers?.[q.id]));
 });
};
const filterActivitiesByCompletion=(activities:LocalActivity[],filter:ActivityCompletionFilter,questions:LocalMCQ[],attempts:LocalMCQAttempt[])=>{
 if(filter==='all')return activities;
 return activities.filter(activity=>activityIsCompleted(activity,questions,attempts)===(filter==='done'));
};const reminderOptions=[{value:5,label:'5 minutes before'},{value:10,label:'10 minutes before'},{value:15,label:'15 minutes before'},{value:30,label:'30 minutes before'},{value:60,label:'1 hour before'},{value:120,label:'2 hours before'},{value:360,label:'6 hours before'},{value:720,label:'12 hours before'},{value:1440,label:'1 day before'},{value:2880,label:'2 days before'},{value:10080,label:'1 week before'}];

const learningStages: {name:LearningStage; description:string; detail:string}[] = [
 {name:'Preclinicals',description:'Build your foundations.',detail:'Basic medical sciences and foundational learning.'},
 {name:'Clinicals',description:'Learn through clinical practice.',detail:'Clinical rotations, specialties, cases and practical learning.'},
];

function AccountAccessPanel({
 stage,
 onProfileNameChange,
 onAccessStateChange,
 showProfileDetails=false
}:{
 stage:LearningStage;
 showProfileDetails?:boolean; onProfileNameChange:(name:string)=>void;
 onAccessStateChange:(state:{
  loading:boolean;
  signedIn:boolean;
  userId:string|null;
  onboardingCompleted:boolean;
  learningStage:LearningStage|null;
})=>void;
}) {
 const supabase = useMemo(() => createClient(), []);
 const [user,setUser] = useState<import('@supabase/supabase-js').User|null>(null);
 const [mode,setMode] = useState<'choice'|'signup'|'login'>('choice');
 const [email,setEmail] = useState('');
 const [password,setPassword] = useState('');
 const [displayName,setDisplayName] = useState('');
 const [loading,setLoading] = useState(true);
const [authReady,setAuthReady] = useState(false);
 const [submitting,setSubmitting] = useState(false);
const [editingName,setEditingName] = useState(false);
const [originalDisplayName,setOriginalDisplayName] = useState('');
const [savingName,setSavingName] = useState(false);
 const [message,setMessage] = useState('');
 const [error,setError] = useState('');

  useEffect(()=>{
  let active = true;

  const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,session)=>{
   if(active){
    setUser(session?.user ?? null);
    setAuthReady(true);
   }
  });

  supabase.auth.getSession().then(({data,error})=>{
   if(!active)return;
   if(error)setError(error.message);
   setUser(data.session?.user ?? null);
   setAuthReady(true);
  });

  return ()=>{
   active = false;
   subscription.unsubscribe();
  };
 },[supabase]);
  useEffect(()=>{
  let active = true;

if(!authReady)return;

  if(!user){
   setLoading(false);
   onAccessStateChange({
  loading:false,
  signedIn:false,
  userId:null,
  onboardingCompleted:false,
  learningStage:null
});
   return;
  }

  setLoading(true);

  const loadProfile = async()=>{
   const {data,error} = await supabase
    .from('profiles')
    .select('display_name,learning_stage,onboarding_completed')
    .eq('id',user.id)
    .maybeSingle();

   if(!active)return;

   if(error){
    setError(error.message);
    setLoading(false);
    onAccessStateChange({
  loading:false,
  signedIn:true,
  userId:user.id,
  onboardingCompleted:false,
  learningStage:null
});
    return;
   }

   if(data){
    const name = data.display_name || '';
    const validStage = data.learning_stage === 'Clinicals' || data.learning_stage === 'Preclinicals'
     ? data.learning_stage : null;

    setDisplayName(name);
    onProfileNameChange(name);
    setLoading(false);

    onAccessStateChange({
  loading:false,
  signedIn:true,
  userId:user.id,
  onboardingCompleted:data.onboarding_completed === true,
  learningStage:validStage
});
    return;
   }

   const metadataName = typeof user.user_metadata?.display_name === 'string'
    ? user.user_metadata.display_name
    : '';

   const {error:insertError} = await supabase.from('profiles').insert({
    id:user.id,
    display_name:metadataName,
    onboarding_completed:false
   });

   if(!active)return;

   if(insertError){
    setError(insertError.message);
    setLoading(false);
    onAccessStateChange({
  loading:false,
  signedIn:true,
  userId:user.id,
  onboardingCompleted:false,
  learningStage:null
});
   }else{
    setDisplayName(metadataName);
    onProfileNameChange(metadataName);
    setLoading(false);
    onAccessStateChange({
  loading:false,
  signedIn:true,
  userId:user.id,
  onboardingCompleted:false,
  learningStage:null
});
   }
  };

  loadProfile();
  return ()=>{active=false;};
 },[authReady,user,supabase,onProfileNameChange,onAccessStateChange]);

 const handleSubmit = async(e:React.FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  setError('');
  setMessage('');
  setSubmitting(true);

  try{
   if(mode==='signup'){
    const {data,error} = await supabase.auth.signUp({
     email:email.trim(),
     password,
     options:{data:{display_name:displayName.trim()}}
    });
    if(error)throw error;
    if(data.session){
     setMessage('Your Vault account has been created and you are signed in.');
    }else{
     setMessage('Account created. Check your email for a confirmation link before signing in.');
    }
   }else{
    const {error} = await supabase.auth.signInWithPassword({
     email:email.trim(),
     password
    });
    if(error)throw error;
    setMessage('You are signed in to Vault.');
   }
  }catch(err){
   setError(err instanceof Error?err.message:'Something went wrong. Please try again.');
  }finally{
   setSubmitting(false);
  }
 };

const handleGoogleSignIn = async()=>{
 setError('');
 setMessage('');
 setSubmitting(true);
 try {
  const {error} = await supabase.auth.signInWithOAuth({
   provider:'google',
   options:{redirectTo:`${window.location.origin}/auth/callback`}
  });
  if(error)throw error;
 } catch(err) {
  setError(err instanceof Error?err.message:'Could not start Google sign-in.');
  setSubmitting(false);
 }
};

const handleSaveDisplayName = async()=>{
 const newName = displayName.trim();

 if(!newName){
  setError('Display name cannot be empty.');
  return;
 }

 if(!user)return;

 setError('');
 setMessage('');
 setSavingName(true);

 try{
  const {error} = await supabase
   .from('profiles')
   .update({display_name:newName})
   .eq('id',user.id);

  if(error)throw error;

  setDisplayName(newName);
  onProfileNameChange(newName);
  setEditingName(false);
  setMessage('Display name updated successfully.');
 }catch(err){
  setError(err instanceof Error?err.message:'Could not update your display name.');
 }finally{
  setSavingName(false);
 }
};
const handleSignOut = async()=>{
  setError('');
  setMessage('');
  const {error} = await supabase.auth.signOut();
  if(error)setError(error.message);
  else{
   setDisplayName('');
onProfileNameChange('');
   setMessage('You have signed out. Your local Vault data remains on this device.');
  }
 };

 return (
  <section className="panel" style={{marginBottom:24,padding:20}}>
   <div className="eyebrow">VAULT ACCOUNT</div>
   {loading?<p className="fine-print">Checking account statusÃ¢â‚¬Â¦</p>:user?(
     <>
      {showProfileDetails&&(
       <div className="profile-account-identity">
        <div className="profile-body">
         <div className="avatar profile-avatar">
          {(displayName || 'Chief').charAt(0).toUpperCase()}
         </div>
                   {editingName?(
           <div className="profile-name-editor">
            <input
             type="text"
             value={displayName}
             onChange={(e)=>setDisplayName(e.target.value)}
             placeholder="Enter your display name"
             maxLength={40}
             autoFocus
             aria-label="Display name"
            />
            <div className="profile-name-actions">
             <button
              type="button"
              className="primary-button"
              onClick={handleSaveDisplayName}
              disabled={savingName}
             >
              {savingName?'Saving...':'Save'}
             </button>
             <button
              type="button"
              className="outline-button"
              onClick={()=>{
               setDisplayName(originalDisplayName);
               setEditingName(false);
               setError('');
               setMessage('');
              }}
              disabled={savingName}
             >
              Cancel
             </button>
            </div>
           </div>
          ):(
           <div className="profile-name-display">
            <h2>{displayName || 'Chief'}</h2>
            <button
 type="button"
 className="profile-edit-name"
 onClick={()=>{
  setOriginalDisplayName(displayName || 'Chief');
  setDisplayName(displayName || 'Chief');
  setEditingName(true);
  setError('');
  setMessage('');
 }}
 aria-label="Edit display name"
 title="Edit display name"
>
 <Pencil size={14}/>
</button>
           </div>
          )}
          <p>Medical student Ã‚Â· {stage}</p>
         <span className="private-tag"><ShieldCheck size={14}/> Private profile</span>
        </div>
       </div>
      )}
      <div className="account-connected-details">
       <div>
        <h3>{showProfileDetails?'Account details':'Account connected'}</h3>
        <p className="subheading">{user.email}</p>
       </div>
       <button type="button" className="outline-button" onClick={handleSignOut}>
        Sign out
       </button>
      </div>
      {!showProfileDetails&&(
       <p className="fine-print">
        {displayName ? `Profile name: ${displayName}` : 'Your account is active.'}
       </p>
      )}
     </>
   ):(
    <>
     <h3>
 {mode==='signup'?'Create your Vault account':mode==='login'?'Welcome back':'Welcome to Vault'}
</h3>
<p className="fine-print">
 {mode==='signup'
  ?'Create your account to establish your Vault identity.'
  :mode==='login'
  ?'Sign in to access your personal Vault workspace.'
  :'Choose how you would like to continue.'}
</p>

<div style={{margin:'14px 0'}}>
 <button
  type="button"
  className="primary-button"
  style={{width:'100%'}}
  onClick={handleGoogleSignIn}
  disabled={submitting}
 >
  {submitting?'Redirectingâ€¦':'Continue with Google'}
 </button>
</div>
<div style={{margin:'14px 0'}}>
  <button
    type="button"
    onClick={handleGoogleSignIn}
    disabled={submitting}
    style={{width:'100%',padding:'12px',borderRadius:8,border:'1px solid var(--border)',background:'var(--surface)',color:'var(--foreground)',fontWeight:600,cursor:submitting?'not-allowed':'pointer'}}
  >
    {submitting ? 'Redirecting…' : 'Continue with Google'}
  </button>
</div><div style={{display:'flex',gap:8,margin:'14px 0'}}>
 <button type="button" className={mode==='signup'?'primary-button':'outline-button'} onClick={()=>{setMode('signup');setError('');setMessage('');}}>
  Create account
 </button>
 <button type="button" className={mode==='login'?'primary-button':'outline-button'} onClick={()=>{setMode('login');setError('');setMessage('');}}>
  Sign in
 </button>
</div>

{mode!=='choice'&&(
 <form onSubmit={handleSubmit} style={{display:'flex',flexDirection:'column',gap:14}}>
  <div className="auth-field-stack">
   {mode==='signup'&&(
    <label className="event-form-field full">
     Display name
     <input required maxLength={80} value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="What should Vault call you?"/>
    </label>
   )}
   <label className="event-form-field full">
    Email address
    <input required type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/>
   </label>
   <label className="event-form-field full">
    Password
    <input required type="password" minLength={6} autoComplete={mode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 6 characters"/>
   </label>
  </div>
  <button type="submit" className="primary-button" disabled={submitting} style={{alignSelf:'flex-start',width:'auto'}}>
   {submitting?'Please waitÃ¢â‚¬Â¦':mode==='signup'?'Create account':'Sign in'}
  </button>
 </form>
)}
    </>
   )}
   {message&&<p className="fine-print" role="status" style={{marginTop:12}}>{message}</p>}
   {error&&<p role="alert" style={{color:'var(--danger, #b42318)',marginTop:12}}>{error}</p>}
   <p className="fine-print" style={{marginTop:14}}>
    Your existing learning data is still stored locally. Cloud backup and syncing have not been enabled.
   </p>
  </section>
 );
}

export default function VaultPage(){
 const [accessState,setAccessState]=useState<{
  loading:boolean;
  signedIn:boolean;
  userId:string|null;
  onboardingCompleted:boolean;
  learningStage:LearningStage|null;
}>({
  loading:true,
  signedIn:false,
  userId:null,
  onboardingCompleted:false,
  learningStage:null
});
 const supabase = useMemo(() => createClient(), []);
const [accountProfileName,setAccountProfileName]=useState('');
 const [section,setSection]=useState<Section>('Home'); const [query,setQuery]=useState(''); const [theme,setTheme]=useState<'light'|'dark'>('light'); const [iconTheme,setIconTheme]=useState<'light'|'dark'>('light'); const [themePreference,setThemePreference]=useState<'system'|'light'|'dark'>('system'); const [stage,setStage]=useState<LearningStage>('Preclinicals'); const [browseStage,setBrowseStage]=useState<LearningStage>('Preclinicals'); const [showStagePicker,setShowStagePicker]=useState(false); const [pendingStage,setPendingStage]=useState<LearningStage>('Preclinicals'); const [showFinalStageConfirm,setShowFinalStageConfirm]=useState(false); const [transitionLabel,setTransitionLabel]=useState(''); const [showBrowsePicker,setShowBrowsePicker]=useState(false); const [browseCandidate,setBrowseCandidate]=useState<LearningStage>('Clinicals'); const [isReady,setIsReady]=useState(false); const [isFirstVisit,setIsFirstVisit]=useState(false); const [notice,setNotice]=useState('');
 const [driveStatus,setDriveStatus]=useState<'checking'|'connected'|'not_connected'|'error'>('checking');
 const [driveEmail,setDriveEmail]=useState('');
 const [driveBusy,setDriveBusy]=useState(false);
 const [driveMessage,setDriveMessage]=useState('');
 const [showRestoreBackup,setShowRestoreBackup]=useState(false);
 const [restoreBackupData,setRestoreBackupData]=useState<unknown>(null);
 const [restoreBackupName,setRestoreBackupName]=useState('');
 const [restoreBackupError,setRestoreBackupError]=useState('');
 const [restoreBackupPreview,setRestoreBackupPreview]=useState<{calendarEvents:number;clinicalCatalogue:number;personalActivities:number;personalQuestions:number;personalAttempts:number;duplicates:number}|null>(null);
 const [restoreBackupBusy,setRestoreBackupBusy]=useState(false);
 const [calendarMonth,setCalendarMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1));
 const [selectedDate,setSelectedDate]=useState(()=>localDateKey(new Date()));
 const [calendarView,setCalendarView]=useState<'Month'|'Week'|'Day'|'Agenda'>('Month');
 const [remindersEnabled,setRemindersEnabled]=useState(true); const [defaultReminder,setDefaultReminder]=useState(10); const [notificationPermission,setNotificationPermission]=useState('unsupported'); const [showCalendarPreferences,setShowCalendarPreferences]=useState(false); const notifiedReminders=useRef<Set<string>>(new Set());
 const [calendarEvents,setCalendarEvents]=useState<VaultEvent[]>([]);
 const [showEventEditor,setShowEventEditor]=useState(false);
 const [editingEventId,setEditingEventId]=useState<string|null>(null);
 const [eventTitle,setEventTitle]=useState(''); const [eventDate,setEventDate]=useState(()=>localDateKey(new Date()));
 const [eventStart,setEventStart]=useState('09:00'); const [eventEnd,setEventEnd]=useState('10:00');
 const [eventCategory,setEventCategory]=useState<VaultEvent['category']>('Study');
 const [eventLocation,setEventLocation]=useState(''); const [eventNotes,setEventNotes]=useState(''); const [eventRecurrence,setEventRecurrence]=useState<'none'|'weekly'>('none'); const [eventReminderMinutes,setEventReminderMinutes]=useState<number[]>([10]);
 const [clinicalCourses,setClinicalCourses]=useState<ClinicalCourse[]>(initialClinicalCourses); const [showCatalogueManager,setShowCatalogueManager]=useState(false); const [showArchivedCourses,setShowArchivedCourses]=useState(false); const [courseName,setCourseName]=useState(''); const [courseDetail,setCourseDetail]=useState(''); const [editingCourseId,setEditingCourseId]=useState<string|null>(null);
 const [vaultGroups,setVaultGroups]=useState<LocalGroup[]>([]); const [groupActivities,setGroupActivities]=useState<LocalActivity[]>([]);
 const [personalActivitySort,setPersonalActivitySort]=useState<ActivitySort>('upcoming');
 const [groupActivitySort,setGroupActivitySort]=useState<ActivitySort>('upcoming');
 const [personalCompletionFilter,setPersonalCompletionFilter]=useState<ActivityCompletionFilter>('all');
 const [groupCompletionFilter,setGroupCompletionFilter]=useState<ActivityCompletionFilter>('all');
 const [showPersonalSortMenu,setShowPersonalSortMenu]=useState(false);
 const [showGroupSortMenu,setShowGroupSortMenu]=useState(false);
 const [showGroupEditor,setShowGroupEditor]=useState(false); const [groupName,setGroupName]=useState(''); const [groupDescription,setGroupDescription]=useState(''); const [groupStage,setGroupStage]=useState<LearningStage>('Preclinicals'); const [groupVisibility,setGroupVisibility]=useState<'private'|'discoverable'>('private');
 const [activeGroupId,setActiveGroupId]=useState<string|null>(null);
 const [highlightedActivityId,setHighlightedActivityId]=useState<string|null>(null);
const [discoverableGroups,setDiscoverableGroups]=useState<LocalGroup[]>([]);
const [groupInvites,setGroupInvites]=useState<{id:string;group_id:string;invite_code:string;expires_at:string|null;revoked_at:string|null;max_uses:number|null;use_count:number}[]>([]);
const [joinRequests,setJoinRequests]=useState<{id:string;group_id:string;user_id:string;display_name:string|null;message:string;created_at:string}[]>([]);
const [groupMemberDetails,setGroupMemberDetails]=useState<{user_id:string;display_name:string;member_role:string;joined_at:string}[]>([]);
const [inviteExpiryAmount,setInviteExpiryAmount]=useState('7');
const [inviteExpiryUnit,setInviteExpiryUnit]=useState<'hours'|'days'|'weeks'|'months'|'years'>('days');
const [inviteNeverExpires,setInviteNeverExpires]=useState(false);
const [inviteCode,setInviteCode]=useState('');
const [inviteReusable,setInviteReusable]=useState(false);
const [membershipLoading,setMembershipLoading]=useState(false);
const [cloudSyncLoading,setCloudSyncLoading]=useState(false);
const [groupRefreshKey,setGroupRefreshKey]=useState(0);
const [notifications,setNotifications]=useState<VaultNotification[]>([]);
const [showNotifications,setShowNotifications]=useState(false);
const [mcqQuestions,setMcqQuestions]=useState<LocalMCQ[]>([]); const [attemptQuestions,setAttemptQuestions]=useState<LocalMCQ[]>([]); const [mcqAttempts,setMcqAttempts]=useState<LocalMCQAttempt[]>([]); const [groupAssessmentParticipants,setGroupAssessmentParticipants]=useState<LocalAssessmentParticipant[]>([]); const [assessmentActivityId,setAssessmentActivityId]=useState<string|null>(null); const [showAssessmentBuilder,setShowAssessmentBuilder]=useState(false);
const [showActivityEditor,setShowActivityEditor]=useState(false); const [activityEditorStage,setActivityEditorStage]=useState<'details'|'rules'>('details'); const [showAssessmentAttempt,setShowAssessmentAttempt]=useState(false); const [mcqPrompt,setMcqPrompt]=useState(''); const [mcqKind,setMcqKind]=useState<'single'|'multiple'|'true_false'|'matching'|'fill_blank'|'practical'|'image_identification'>('single'); const [mcqMatchingPairs,setMcqMatchingPairs]=useState([{left:'',right:''},{left:'',right:''},{left:'',right:''}]); const [mcqStationTitle,setMcqStationTitle]=useState(''); const [mcqStationInstructions,setMcqStationInstructions]=useState(''); const [mcqStationDuration,setMcqStationDuration]=useState(5); const [mcqChecklistItems,setMcqChecklistItems]=useState<string[]>(['','']); const [mcqImageData,setMcqImageData]=useState(''); const [mcqCorrectText,setMcqCorrectText]=useState(''); const [mcqCorrectIndices,setMcqCorrectIndices]=useState<number[]>([0]); const [mcqOptions,setMcqOptions]=useState(['','','','']); const [mcqCorrectIndex,setMcqCorrectIndex]=useState(0); const [mcqExplanation,setMcqExplanation]=useState(''); const [mcqPoints,setMcqPoints]=useState('1'); const [mcqTopic,setMcqTopic]=useState(''); const [mcqDifficulty,setMcqDifficulty]=useState<'Easy'|'Moderate'|'Difficult'>('Moderate'); const [questionFilter,setQuestionFilter]=useState(''); const [questionDifficultyFilter,setQuestionDifficultyFilter]=useState('All'); const [showAssessmentPreview,setShowAssessmentPreview]=useState(false); const [mcqError,setMcqError]=useState(''); const [editingMCQId,setEditingMCQId]=useState<string|null>(null); const [attemptAnswers,setAttemptAnswers]=useState<Record<string,number|number[]|string>>({}); const [attemptQuestionOrder,setAttemptQuestionOrder]=useState<string[]>([]); const [attemptStartedAt,setAttemptStartedAt]=useState<number|null>(null); const [attemptSecondsLeft,setAttemptSecondsLeft]=useState(0); const [attemptResult,setAttemptResult]=useState<LocalMCQAttempt|null>(null); const [activityDraftId,setActivityDraftId]=useState<string|null>(null); const [activityOwner,setActivityOwner]=useState<'group'|'personal'>('group'); const [activityTitle,setActivityTitle]=useState(''); const [activityTitleError,setActivityTitleError]=useState(''); const [activityFormError,setActivityFormError]=useState(''); const [activityDescription,setActivityDescription]=useState(''); const [activityFormat,setActivityFormat]=useState('MCQ'); const [activityCourse,setActivityCourse]=useState('Anatomy'); const [activityDate,setActivityDate]=useState(()=>localDateKey(new Date())); const [activityTime,setActivityTime]=useState('18:00'); const [activityCloseDate,setActivityCloseDate]=useState(''); const [activityCloseTime,setActivityCloseTime]=useState(''); const [activityDuration,setActivityDuration]=useState(30); const [activityAccess,setActivityAccess]=useState<LocalActivity['access']>('group_only'); const [activityQuestionCount,setActivityQuestionCount]=useState(20); const [activityAttempts,setActivityAttempts]=useState<'1'|'2'|'custom'|'unlimited'>('1');
const [finishingAssessment,setFinishingAssessment]=useState(false); const [activityCustomAttempts,setActivityCustomAttempts]=useState('3'); const [activityShuffle,setActivityShuffle]=useState(true); const [activityFeedback,setActivityFeedback]=useState<LocalActivity['feedback']>('after_submission');
 const isStorageInitializedRef = useRef(false);
 const quarantinedKeysRef = useRef<Set<string>>(new Set());
 const [quarantinedKeys, setQuarantinedKeys] = useState<Record<string, { key: string; raw: string; reason: string }>>({});

 const validateRecord = (key: string, item: unknown): boolean => {
  if (!item || typeof item !== 'object') return false;
  const it = item as Record<string, unknown>;
  if (key === 'vault-calendar-events') return typeof it.id === 'string' && typeof it.title === 'string' && typeof it.date === 'string' && typeof it.start === 'string' && typeof it.end === 'string';
  if (key === 'vault-clinical-catalogue') return typeof it.id === 'string' && it.id.trim().length > 0 && typeof it.name === 'string' && it.name.trim().length > 0 && (it.detail === undefined || typeof it.detail === 'string') && (it.archived === undefined || typeof it.archived === 'boolean');
  if (key === 'vault-groups') return typeof it.id === 'string' && it.id.trim().length > 0 && typeof it.name === 'string' && it.name.trim().length > 0 && (it.learningStage === 'Preclinicals' || it.learningStage === 'Clinicals' || it.learningStage === 'Transition') && (it.courses === undefined ? Array.isArray(it.courseIds) : Array.isArray(it.courses));
  if (key === 'vault-group-activities') return typeof it.id === 'string' && typeof it.title === 'string' && typeof it.format === 'string' && typeof it.course === 'string' && (typeof it.groupId === 'string' || it.ownerType === 'personal');
  if (key === 'vault-mcq-questions') return typeof it.id === 'string' && typeof it.activityId === 'string' && typeof it.prompt === 'string' && typeof it.points === 'number' && (it.options === undefined || Array.isArray(it.options));
  if (key === 'vault-mcq-attempts') return typeof it.id === 'string' && typeof it.activityId === 'string' && typeof it.score === 'number' && typeof it.total === 'number' && (it.answers === undefined || (typeof it.answers === 'object' && it.answers !== null && !Array.isArray(it.answers)));
  if (key === 'vault-calendar-reminder-settings') {
   return !Array.isArray(it)
    && (it.enabled === undefined || typeof it.enabled === 'boolean')
    && (it.defaultReminder === undefined || (typeof it.defaultReminder === 'number' && [0,5,10,15,30,60,120,360,720,1440,2880,10080].includes(it.defaultReminder as number)));
  }
  return false;
 };

  const normalizeRecord = <T,>(key: string, item: unknown): T => {
    if (!item || typeof item !== 'object') return item as T;
    const it = { ...(item as Record<string, unknown>) };

    if (key === 'vault-clinical-catalogue') {
      if (it.detail === undefined) it.detail = '';
      if (it.archived === undefined) it.archived = false;
    } else if (key === 'vault-groups') {
      if (it.learningStage === 'Transition') it.learningStage = 'Preclinicals';
      if (it.courses === undefined && Array.isArray(it.courseIds)) {
        it.courses = it.courseIds;
      }
    } else if (key === 'vault-mcq-attempts') {
      if (it.answers === undefined) it.answers = {};
    } else if (key === 'vault-calendar-reminder-settings') {
      if (it.enabled === undefined) it.enabled = true;
      if (it.defaultReminder === undefined) it.defaultReminder = 10;
    }

    return it as T;
  };

 useEffect(()=>{
  if(accessState.signedIn && !accessState.loading){
   if(accessState.onboardingCompleted && accessState.learningStage){
    setStage(accessState.learningStage);
    setBrowseStage(accessState.learningStage);
    setIsFirstVisit(false);
   }else{
    setIsFirstVisit(true);
   }
  }
 },[accessState]);
 useEffect(()=>{
  if(accessState.loading || !accessState.signedIn || accessState.onboardingCompleted)return;

  let active=true;
  setDriveStatus('checking');
  setDriveMessage('');

  fetch('/api/google-drive/status',{cache:'no-store'})
   .then(async response=>{
    if(!response.ok)throw new Error('Could not check Google Drive connection.');
    return response.json();
   })
   .then(data=>{
    if(!active)return;
    setDriveStatus(data.connected?'connected':'not_connected');
    setDriveEmail(data.email||'');
   })
   .catch(()=>{
    if(!active)return;
    setDriveStatus('error');
   });

  return ()=>{active=false;};
 },[accessState.loading,accessState.signedIn,accessState.onboardingCompleted]);

 useEffect(()=>{
  if(section!=='Groups'||!activeGroupId||!highlightedActivityId)return;
  if(!groupActivities.some(a=>a.id===highlightedActivityId&&a.groupId===activeGroupId))return;
  const target=document.getElementById(`group-activity-${highlightedActivityId}`);
  target?.scrollIntoView({behavior:'smooth',block:'center'});
 },[section,activeGroupId,highlightedActivityId,groupActivities]);
 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);
  const code=params.get('invite')?.trim();

  if(!code)return;

  setInviteCode(code);
  setSection('Groups');
  setNotice('Invitation link detected. Sign in if prompted, then join the group.');
 },[]);
 useEffect(()=>{
  const savedTheme=window.localStorage.getItem('vault-theme');
  const preference: 'system'|'light'|'dark' = savedTheme==='dark'||savedTheme==='light' ? savedTheme : 'system';
  const systemDark=window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTheme=preference==='system'?(systemDark?'dark':'light'):preference;
  setThemePreference(preference);
  setTheme(initialTheme);
setIconTheme(initialTheme);
  document.documentElement.dataset.theme=initialTheme;
  document.documentElement.style.colorScheme=initialTheme;

  setNotificationPermission(typeof window!=='undefined'&&'Notification' in window?Notification.permission:'unsupported');
  const quarantine: Record<string, { key: string; raw: string; reason: string }> = {};
    const loadKey = <T,>(key: string, isRecordValid: (v: unknown) => boolean, assign: (data: T) => void) => {
    let raw: string | null = null;

try {
  raw = window.localStorage.getItem(key);
  if (raw === null) return;

  const parsed: unknown = JSON.parse(raw);

      if (key === 'vault-calendar-reminder-settings') {
        if (!validateRecord(key, parsed)) {
          throw new Error('Invalid reminder configuration structure.');
        }
        assign(normalizeRecord<T>(key, parsed));
        return;
      }

      if (!Array.isArray(parsed)) {
        throw new Error('Expected a JSON array of records.');
      }

      if (!parsed.every(item => isRecordValid(item))) {
        throw new Error('One or more items in the collection have an invalid record structure.');
      }

      const normalized = parsed.map(item => normalizeRecord(key, item));
      assign(normalized as T);
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Invalid JSON syntax';
      quarantinedKeysRef.current.add(key);
      quarantine[key] = { key, raw: raw ?? '', reason };
      console.error(`[Vault Storage Protection] Loading failed for "${key}":`, err);
    }
  };

  loadKey('vault-calendar-events', (v) => validateRecord('vault-calendar-events', v), setCalendarEvents);
  loadKey('vault-calendar-reminder-settings', () => true, (prefs: any) => { setRemindersEnabled(prefs.enabled); setDefaultReminder(prefs.defaultReminder); });
  loadKey('vault-clinical-catalogue', (v) => validateRecord('vault-clinical-catalogue', v), setClinicalCourses);
  loadKey('vault-groups', (v) => validateRecord('vault-groups', v), setVaultGroups);
  loadKey('vault-group-activities', (v) => validateRecord('vault-group-activities', v), setGroupActivities);
  loadKey('vault-mcq-questions', (v) => validateRecord('vault-mcq-questions', v), setMcqQuestions);
  loadKey('vault-mcq-attempts', (v) => validateRecord('vault-mcq-attempts', v), setMcqAttempts);
  if (Object.keys(quarantine).length > 0) setQuarantinedKeys(quarantine);
  isStorageInitializedRef.current = true;
  setIsReady(true);
 },[]);
 useEffect(()=>{
  const userId=accessState.userId;
  const learningStage=accessState.learningStage;

  if(
   !isReady ||
   accessState.loading ||
   !accessState.signedIn ||
   !accessState.onboardingCompleted ||
   !userId ||
   !learningStage
  ) return;

  let active=true;
  setCloudSyncLoading(true);

  const loadCloudGroups=async()=>{
   const {data:membershipRows,error:membershipError}=await supabase
    .from('vault_group_members')
    .select('group_id')
    .eq('user_id',userId);

   if(membershipError) throw membershipError;

   const groupIds=Array.from(
    new Set((membershipRows??[]).map(row=>row.group_id))
   );

   let groupsData:any[]=[];

   if(groupIds.length>0){
    const {data,error}=await supabase
     .from('vault_groups')
     .select('*')
     .in('id',groupIds)
     .eq('learning_stage',learningStage);

    if(error) throw error;
    groupsData=data??[];
   }

   const visibleGroupIds=groupsData.map(group=>group.id);

   let inviteRows:any[]=[];

   if(visibleGroupIds.length>0){
    const {data,error}=await supabase
     .from('vault_group_invites')
     .select('id,group_id,invite_code,expires_at,revoked_at,max_uses,use_count')
     .in('group_id',visibleGroupIds);

    if(error) throw error;
    inviteRows=data??[];
   }

   let memberRows:any[]=[];

   if(visibleGroupIds.length>0){
    const {data,error}=await supabase
     .from('vault_group_members')
     .select('group_id,user_id,member_role')
     .in('group_id',visibleGroupIds);

    if(error) throw error;
    memberRows=data??[];
   }

   const {data:activityRows,error:activityError}=await supabase
    .from('vault_group_activities')
    .select('*');

   if(activityError) throw activityError;
const {data:discoverableRows,error:discoverableError}=await supabase
 .from('vault_groups')
 .select('*')
 .eq('visibility','discoverable')
 .eq('learning_stage',learningStage);

if(discoverableError) throw discoverableError;
const {data:requestRows,error:requestError}=await supabase
 .rpc('get_vault_group_join_requests');

if(requestError) throw requestError;

   if(!active) return;

setJoinRequests(requestRows??[]);
setGroupInvites(inviteRows??[]);
   const mappedGroups:LocalGroup[]=groupsData.map(group=>({
    id:group.id,
    name:group.name,
    description:group.description??'',
    learningStage:group.learning_stage as LearningStage,
    courses:group.courses??[],
    visibility:group.visibility as LocalGroup['visibility'],
    createdAt:group.created_at,
    members:memberRows
     .filter(member=>member.group_id===group.id)
     .map(member=>member.user_id),
    managerId:group.manager_id??'',
    managerIds:memberRows.filter(member=>member.group_id===group.id&&member.member_role==='manager').map(member=>member.user_id)
   }));

const mappedDiscoverableGroups:LocalGroup[]=(discoverableRows??[])
 .filter(group=>!visibleGroupIds.includes(group.id))
 .map(group=>({
  id:group.id,
  name:group.name,
  description:group.description??'',
  learningStage:group.learning_stage as LearningStage,
  courses:group.courses??[],
  visibility:group.visibility as LocalGroup['visibility'],
  createdAt:group.created_at,
  members:[],
  managerId:group.manager_id??'',
  managerIds:[]
 }));
   const mappedActivities:LocalActivity[]=(activityRows??[])
    .filter(activity=>
     activity.group_id===null ||
     visibleGroupIds.includes(activity.group_id)
    )
    .map(activity=>({
     id:activity.id,
     ownerId:activity.owner_id,
     groupId:activity.group_id??'__personal__',
     ownerType:activity.group_id===null?'personal':'group',
     learningStage:activity.learning_stage as LearningStage,
     title:activity.title,
     description:activity.description??'',
     format:activity.format,
     course:activity.course??'',
     scheduledAt:activity.scheduled_at,
     closesAt:activity.closes_at??undefined,
     resultsReleasedAt:activity.results_released_at??undefined,
     createdAt:activity.created_at,
     duration:Number(activity.duration??0),
     access:activity.access as LocalActivity['access'],
     status:activity.status as LocalActivity['status'],
     assessmentPublished:Boolean(activity.assessment_published),
     shareCode:activity.share_code??undefined,
     questionCount:Number(activity.question_count??0),
     attempts:activity.unlimited_attempts
      ? 'unlimited'
      : Number(activity.attempts??1),
     shuffle:Boolean(activity.shuffle),
     feedback:activity.feedback as LocalActivity['feedback']
    }));

   const activityIds=mappedActivities.map(activity=>activity.id);

   if(activityIds.length>0){
    const {data:participantRows,error:participantError}=await supabase
     .from('vault_group_assessment_participants')
     .select('*')
     .in('activity_id',activityIds);

    if(participantError){
     console.error('Could not load assessment participants:',participantError);
    }else{
     const mappedParticipants:LocalAssessmentParticipant[]=(participantRows??[]).map(row=>({
      activityId:row.activity_id,
      userId:row.user_id,
      displayName:row.display_name??'Member',
      status:row.status,
      attemptCount:Number(row.attempt_count??0),
      requiredAttempts:row.required_attempts==null?null:Number(row.required_attempts),
      completedAt:row.completed_at??undefined
     }));
     if(active)setGroupAssessmentParticipants(mappedParticipants);
    }
    const {data:questionRows,error:questionError}=await supabase
     .from('vault_mcq_questions')
.select('*')
.in('activity_id',activityIds)
.order('activity_id',{ascending:true})
.order('sort_order',{ascending:true});

    if(questionError){
     console.error('Could not load assessment questions:',questionError);
    }else{
     const mappedQuestions:LocalMCQ[]=(questionRows??[]).map(row=>({
      id:row.id,
      activityId:row.activity_id,
      createdBy:row.created_by,
      prompt:row.prompt,
      options:row.options??[],
      correctIndex:Number(row.correct_index??0),
      correctIndices:row.correct_indices??undefined,
      kind:row.kind as LocalMCQ['kind'],
      stationTitle:row.station_title??undefined,
      stationInstructions:row.station_instructions??undefined,
      stationDuration:row.station_duration==null?undefined:Number(row.station_duration),
      checklistItems:row.checklist_items??undefined,
      matchingPairs:row.matching_pairs??undefined,
      correctText:row.correct_text??undefined,
      explanation:row.explanation??'',
      points:Number(row.points??1),
      topic:row.topic??undefined,
      difficulty:row.difficulty as LocalMCQ['difficulty'],
      createdAt:row.created_at
     }));

     if(active){
      setMcqQuestions(current=>[
       ...mappedQuestions,
       ...current.filter(local=>!mappedQuestions.some(cloud=>cloud.id===local.id))
      ]);
     }
    }

    const {data:attemptRows,error:attemptError}=await supabase
     .from('vault_mcq_attempts')
     .select('*')
     .in('activity_id',activityIds);

    if(attemptError){
     console.error('Could not load assessment attempts:',attemptError);
    }else{
     const mappedAttempts:LocalMCQAttempt[]=(attemptRows??[]).map(row=>({
      id:row.id,
      activityId:row.activity_id,
      startedAt:row.started_at??undefined,
      submittedAt:row.submitted_at,
      elapsedSeconds:row.elapsed_seconds==null?undefined:Number(row.elapsed_seconds),
      durationSeconds:row.duration_seconds==null?undefined:Number(row.duration_seconds),
      questionOrder:row.question_order??undefined,
      answers:row.answers??{},
      score:Number(row.score??0),
      total:Number(row.total??0)
     }));

     if(active){
      setMcqAttempts(current=>[
       ...mappedAttempts,
       ...current.filter(local=>!mappedAttempts.some(cloud=>cloud.id===local.id))
      ]);
     }
    }
   }

   setVaultGroups(mappedGroups);
setDiscoverableGroups(mappedDiscoverableGroups);

if(safeSetItem('vault-group-activities',mappedActivities)){
 setGroupActivities(mappedActivities);
}else{
 setNotice('Cloud activities loaded, but local storage was not updated. Check Storage Protection.');
}

   setCloudSyncLoading(false);
  };

  loadCloudGroups().catch(error=>{
   if(active){
    setCloudSyncLoading(false);
    console.error('Vault cloud loading failed:',error);
    setNotice(`Could not load cloud groups: ${error.message??'Unknown error'}`);
   }
  });

  return ()=>{active=false;setCloudSyncLoading(false);};
 },[
  groupRefreshKey,
  isReady,
  accessState.loading,
  accessState.signedIn,
  accessState.userId,
  accessState.onboardingCompleted,
  accessState.learningStage,
  supabase
 ]);
 useEffect(()=>{
  const userId=accessState.userId;

  if(!accessState.signedIn||!userId){
   setNotifications([]);
   return;
  }

  let active=true;

  const loadNotifications=async()=>{
   const {data,error}=await supabase
    .from('vault_notifications')
    .select('*')
    .eq('recipient_id',userId)
    .order('created_at',{ascending:false})
    .limit(50);

   if(error){
    console.error('Could not load Vault notifications:',error.message);
    return;
   }

   if(active)setNotifications((data??[]) as VaultNotification[]);
  };

  void loadNotifications();

  const channel=supabase
   .channel(`vault-notifications-${userId}`)
   .on('postgres_changes',{
    event:'INSERT',
    schema:'public',
    table:'vault_notifications',
    filter:`recipient_id=eq.${userId}`
   },payload=>{
    const incoming=payload.new as VaultNotification;
    setNotifications(current=>[
     incoming,
     ...current.filter(item=>item.id!==incoming.id)
    ].slice(0,50));
   })
   .subscribe();

  return ()=>{
   active=false;
   void supabase.removeChannel(channel);
  };
 },[accessState.signedIn,accessState.userId,supabase]);
 useEffect(()=>{
  if(!accessState.signedIn||!accessState.userId)return;

  const channel=supabase
   .channel(`vault-membership-${accessState.userId}`)
   .on('postgres_changes',{
    event:'*',
    schema:'public',
    table:'vault_group_members'
   },()=>{
    setGroupRefreshKey(current=>current+1);
   })
   .on('postgres_changes',{
    event:'*',
    schema:'public',
    table:'vault_group_join_requests'
   },()=>{
    setGroupRefreshKey(current=>current+1);
   })
      .on('postgres_changes',{
    event:'*',
    schema:'public',
    table:'vault_group_activities'
   },() => {
    setGroupRefreshKey(current=>current+1);
   })
.subscribe();

  return ()=>{
   void supabase.removeChannel(channel);
  };
 },[accessState.signedIn,accessState.userId,supabase]);

 useEffect(()=>{
  const userId=accessState.userId;
  if(!accessState.signedIn||!userId)return;

  const checkMemberships=async()=>{
   const {data,error}=await supabase
    .from('vault_group_members')
    .select('group_id')
    .eq('user_id',userId);

   if(error)return;
   const actualIds=Array.from(new Set((data??[]).map(row=>row.group_id))).sort();
   const loadedIds=Array.from(new Set(vaultGroups.filter(group=>group.members.includes(userId)).map(group=>group.id))).sort();

   if(JSON.stringify(actualIds)!==JSON.stringify(loadedIds)){
    setGroupRefreshKey(current=>current+1);
   }
  };

  const timer=window.setInterval(()=>{void checkMemberships();},5000);
  return ()=>window.clearInterval(timer);
 },[accessState.signedIn,accessState.userId,supabase,vaultGroups]);

 useEffect(()=>{
  if(!notice)return;
  const timer=window.setTimeout(()=>setNotice(''),3500);
  return ()=>window.clearTimeout(timer);
 },[notice]);
 useEffect(()=>{
  if(section==='Learn')window.scrollTo({top:0,left:0,behavior:'auto'});
 },[section]);
 useEffect(()=>{
  if(!isReady||!remindersEnabled||notificationPermission!=='granted'||typeof window==='undefined')return;
  const checkReminders=()=>{const now=new Date();const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());for(const event of calendarEvents){const base=new Date(`${event.date}T12:00:00`);const daysAhead=Math.max(0,Math.floor((today.getTime()-new Date(base.getFullYear(),base.getMonth(),base.getDate()).getTime())/86400000));let occurrence=new Date(base);if(event.recurrence==='weekly'&&daysAhead>0){const weeks=Math.floor(daysAhead/7);occurrence.setDate(occurrence.getDate()+weeks*7);if(occurrence<today)occurrence.setDate(occurrence.getDate()+7);}if(occurrence<today)continue;const dateKey=localDateKey(occurrence);const start=new Date(`${dateKey}T${event.start}:00`);const rawReminders=event.reminderMinutes??[defaultReminder];const reminderList=Array.isArray(rawReminders)?rawReminders:[rawReminders];for(const minutes of reminderList){if(!minutes)continue;const reminderAt=new Date(start.getTime()-minutes*60000);const key=`${event.id}:${dateKey}:${minutes}`;if(now>=reminderAt&&now<start&&!notifiedReminders.current.has(key)){try{const label=minutes>=10080?'1 week':minutes>=2880?`${minutes/1440} days`:minutes>=1440?'1 day':minutes>=60?`${minutes/60} hour${minutes/60===1?'':'s'}`:`${minutes} minutes`;new Notification(`${event.title} Ã‚Â· ${label} before`,{body:`Starts at ${event.start}${event.location?` Ã‚Â· ${event.location}`:''}`,tag:key});notifiedReminders.current.add(key);}catch{}}}}};
  checkReminders();const timer=window.setInterval(checkReminders,30000);return()=>window.clearInterval(timer);
 },[isReady,remindersEnabled,notificationPermission,calendarEvents,defaultReminder]);
 const runStageTransition=(label:string,complete:()=>void)=>{
  setTransitionLabel(label);
  window.setTimeout(()=>{complete();setTransitionLabel('');},1200);
 };
 const chooseStage=async(next:LearningStage)=>{
  const firstVisit=isFirstVisit;

  const {data:{user},error:userError}=await supabase.auth.getUser();

  if(userError || !user){
   setNotice('Your session could not be verified. Please sign in again.');
   return;
  }

  const {error}=await supabase
   .from('profiles')
   .update({
    learning_stage:next,
    onboarding_completed:true
   })
   .eq('id',user.id);

  if(error){
   setNotice(error.message);
   return;
  }

  setAccessState(current=>({
   ...current,
   signedIn:true,
   onboardingCompleted:true,
   learningStage:next
  }));

  setShowStagePicker(false);
  setShowFinalStageConfirm(false);
  setShowBrowsePicker(false);

  runStageTransition(`Preparing your ${next} learning spaceÃ¢â‚¬Â¦`,()=>{
   setStage(next);
   setBrowseStage(next);
   setPendingStage(next);
   window.localStorage.setItem('vault-primary-stage',next);
   setSection('Home');
   setNotice(firstVisit?'Your learning space is ready.':'Your primary learning stage has been updated.');
   setIsFirstVisit(false);
  });
};
 const requestStageChange=()=>{setShowStagePicker(false);setShowFinalStageConfirm(true);};
 const openConfirmedStageChange=()=>{setShowFinalStageConfirm(false);chooseStage(pendingStage);};
 const openStageSettings=()=>{setPendingStage(stage);setShowStagePicker(true);};
 const openBrowseStage=(next:LearningStage)=>{setShowBrowsePicker(false);setQuery('');setShowCatalogueManager(false);runStageTransition(`Opening ${next}Ã¢â‚¬Â¦`,()=>setBrowseStage(next));};
 const safeSetItem = (key: string, value: unknown): boolean => {
  if (!isStorageInitializedRef.current) {
   console.warn(`[Vault Storage Protection] Write blocked for "${key}": storage initialization and validation are still in progress.`);
   return false;
  }
  if (quarantinedKeysRef.current.has(key)) {
   console.warn(`[Vault Storage Protection] Write blocked for "${key}": key is write-protected to preserve unrecovered data.`);
   setNotice(`Storage write paused: "${key}" contains preserved data that was not overwritten.`);
   return false;
  }
  try {
   window.localStorage.setItem(key, JSON.stringify(value));
   return true;
  } catch (err) {
   console.error(`[Vault] Failed to save "${key}" to localStorage:`, err);
   return false;
  }
 };
 const copyQuarantinedData = (key: string) => {
  const item = quarantinedKeys[key];
  if (item && typeof navigator !== 'undefined' && navigator.clipboard) {
   navigator.clipboard.writeText(item.raw);
   setNotice(`Copied raw data for ${key} to clipboard.`);
  }
 };
   const restoreRepairedData = (key: string) => {
    const input = window.prompt(`Paste repaired JSON for "${key}":`);
    if (!input) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      window.alert(`Invalid JSON syntax: ${err instanceof Error ? err.message : 'Parse error'}`);
      return;
    }

    let normalized: unknown;

    if (key === 'vault-calendar-reminder-settings') {
      if (!validateRecord(key, parsed)) {
        window.alert('Validation failed: Invalid reminder settings structure.');
        return;
      }
      normalized = normalizeRecord(key, parsed);
    } else {
      if (!Array.isArray(parsed)) {
        window.alert(`Validation failed: "${key}" must be a JSON array.`);
        return;
      }

      if (!parsed.every(item => validateRecord(key, item))) {
        window.alert(`Validation failed: One or more records in "${key}" have an invalid structure.`);
        return;
      }

      normalized = parsed.map(item => normalizeRecord(key, item));
    }

    try {
      window.localStorage.setItem(key, JSON.stringify(normalized));
    } catch (err) {
      window.alert(`Storage error: Failed to save to localStorage (${err instanceof Error ? err.message : 'Storage quota or restriction'}). Quarantine remains active.`);
      return;
    }

    quarantinedKeysRef.current.delete(key);
    setQuarantinedKeys(prev => {
      const next = { ...prev };
      delete next[key];
      return next;
    });

    if (key === 'vault-calendar-events') setCalendarEvents(normalized as VaultEvent[]);
    else if (key === 'vault-clinical-catalogue') setClinicalCourses(normalized as ClinicalCourse[]);
    else if (key === 'vault-groups') setVaultGroups(normalized as LocalGroup[]);
    else if (key === 'vault-group-activities') setGroupActivities(normalized as LocalActivity[]);
    else if (key === 'vault-mcq-questions') setMcqQuestions(normalized as LocalMCQ[]);
    else if (key === 'vault-mcq-attempts') setMcqAttempts(normalized as LocalMCQAttempt[]);
    else if (key === 'vault-calendar-reminder-settings') {
      const prefs = normalized as { enabled: boolean; defaultReminder: number };
      setRemindersEnabled(prefs.enabled);
      setDefaultReminder(prefs.defaultReminder);
    }

    setNotice(`"${key}" restored successfully and automatic saving is unblocked.`);
  };
 const resetQuarantinedKey = (key: string) => {
  if (!window.confirm(`Are you sure you want to replace "${key}" with empty data? This will unblock automatic saving.`)) return;
  const clean = key==='vault-clinical-catalogue'?initialClinicalCourses:key==='vault-calendar-reminder-settings'?{enabled:true,defaultReminder:10}:[];
  try {
   window.localStorage.setItem(key, JSON.stringify(clean));
  } catch (err) {
   window.alert(`Storage error: Could not reset "${key}" (${err instanceof Error ? err.message : 'Storage blocked'}). Quarantine remains active.`);
   return;
  }
  quarantinedKeysRef.current.delete(key);
  setQuarantinedKeys(prev => { const next = {...prev}; delete next[key]; return next; });
  if (key==='vault-calendar-events') setCalendarEvents([]);
  else if (key==='vault-clinical-catalogue') setClinicalCourses(initialClinicalCourses);
  else if (key==='vault-groups') setVaultGroups([]);
  else if (key==='vault-group-activities') setGroupActivities([]);
  else if (key==='vault-mcq-questions') setMcqQuestions([]);
  else if (key==='vault-mcq-attempts') setMcqAttempts([]);
  else if (key==='vault-calendar-reminder-settings') { setRemindersEnabled(true); setDefaultReminder(10); }
  setNotice(`"${key}" has been reset and automatic saving is unblocked.`);
 };
 const persistClinicalCourses=(next:ClinicalCourse[])=>{
  if(safeSetItem('vault-clinical-catalogue',next)) setClinicalCourses(next);
};
 const saveClinicalCourse=()=>{
  const cleanName=courseName.trim(); const cleanDetail=courseDetail.trim();
  if(!cleanName){setNotice('Enter a course name before saving.');return;}
  const duplicate=clinicalCourses.some(c=>c.name.toLowerCase()===cleanName.toLowerCase()&&c.id!==editingCourseId);
  if(duplicate){setNotice('A Clinicals course with that name already exists.');return;}
  let next:ClinicalCourse[];
  if(editingCourseId){next=clinicalCourses.map(c=>c.id===editingCourseId?{...c,name:cleanName,detail:cleanDetail}:c);setNotice('Clinical course updated in this browser prototype.');}
  else {next=[...clinicalCourses,{id:`course-${Date.now()}`,name:cleanName,detail:cleanDetail,archived:false}];setNotice('Clinical course added to this browser prototype.');}
  persistClinicalCourses(next);setCourseName('');setCourseDetail('');setEditingCourseId(null);
 };
 const editClinicalCourse=(course:ClinicalCourse)=>{setEditingCourseId(course.id);setCourseName(course.name);setCourseDetail(course.detail);setShowCatalogueManager(true);setShowArchivedCourses(false);};
 const archiveClinicalCourse=(id:string)=>{persistClinicalCourses(clinicalCourses.map(c=>c.id===id?{...c,archived:true}:c));setNotice('Course archived. Its catalogue record is retained in this browser prototype.');};
 const restoreClinicalCourse=(id:string)=>{persistClinicalCourses(clinicalCourses.map(c=>c.id===id?{...c,archived:false}:c));setNotice('Course restored to the active catalogue.');};
 const persistGroups=(next:LocalGroup[])=>{
  if(safeSetItem('vault-groups',next)) setVaultGroups(next);
};
 const persistActivities=(next:LocalActivity[])=>{
  if(safeSetItem('vault-group-activities',next)) setGroupActivities(next);
};
 const persistMCQQuestions=(next:LocalMCQ[])=>{
  if(safeSetItem('vault-mcq-questions',next)) setMcqQuestions(next);
};
 const persistMCQAttempts=(next:LocalMCQAttempt[])=>{
  if(safeSetItem('vault-mcq-attempts',next)) setMcqAttempts(next);
};
 const selectedAssessmentActivity=groupActivities.find(a=>a.id===assessmentActivityId);
 const questionsForAssessment=mcqQuestions.filter(q=>q.activityId===assessmentActivityId);
 const authorQuestionsForAssessment=questionsForAssessment.filter(q=>q.createdBy===accessState.userId);
 const visibleAssessmentQuestions=authorQuestionsForAssessment.filter(q=>(!questionFilter.trim()||`${q.prompt} ${q.topic||''}`.toLowerCase().includes(questionFilter.trim().toLowerCase()))&&(questionDifficultyFilter==='All'||(q.difficulty||'Moderate')===questionDifficultyFilter));
 const openAssessmentBuilder=(activity:LocalActivity)=>{setAssessmentActivityId(activity.id);setEditingMCQId(null);setMcqPrompt('');setMcqKind(questionKindForActivity(activity.format));setMcqMatchingPairs([{left:'',right:''},{left:'',right:''},{left:'',right:''}]);setMcqCorrectText('');setMcqCorrectIndices([0]);setMcqOptions(['','','','']);setMcqCorrectIndex(0);setMcqExplanation('');setMcqPoints('1');setMcqTopic('');setMcqDifficulty('Moderate');setMcqStationTitle('');setMcqStationInstructions('');setMcqStationDuration(5);setMcqChecklistItems(['','']);setMcqImageData('');setQuestionFilter('');setQuestionDifficultyFilter('All');setShowAssessmentPreview(false);setMcqError('');setShowAssessmentBuilder(true);};
 const returnAssessmentToRules=()=>{
 const activity=selectedAssessmentActivity;
 if(!activity||activity.assessmentPublished)return;

 const owner=activity.ownerType==='personal'||activity.groupId==='__personal__'?'personal':'group';
 const scheduled=new Date(activity.scheduledAt);

 setActivityDraftId(activity.id);
 setActivityOwner(owner);
 if(owner==='group')setActiveGroupId(activity.groupId);

 setActivityTitle(activity.title);
 setActivityDescription(activity.description??'');
 setActivityFormat(activity.format);
 setActivityCourse(activity.course??'');
 setActivityDate(localDateKey(scheduled));
 setActivityTime(`${String(scheduled.getHours()).padStart(2,'0')}:${String(scheduled.getMinutes()).padStart(2,'0')}`);
 if(activity.closesAt){const closing=new Date(activity.closesAt);setActivityCloseDate(localDateKey(closing));setActivityCloseTime(`${String(closing.getHours()).padStart(2,'0')}:${String(closing.getMinutes()).padStart(2,'0')}`);}else{setActivityCloseDate('');setActivityCloseTime('');}
 setActivityDuration(activity.duration);
 setActivityAccess(activity.access);
 setActivityQuestionCount(activity.questionCount);
 if(activity.attempts==='unlimited'){
 setActivityAttempts('unlimited');
}else if(activity.attempts===1||activity.attempts===2){
 setActivityAttempts(String(activity.attempts) as '1'|'2');
}else{
 setActivityAttempts('custom');
 setActivityCustomAttempts(String(activity.attempts));
}
 setActivityShuffle(activity.shuffle);
 setActivityFeedback(activity.feedback);
 setActivityFormError('');
 setActivityTitleError('');
 setActivityEditorStage('rules');
 setShowAssessmentBuilder(false);
 setShowActivityEditor(true);
};
 const beginEditMCQ=(question:LocalMCQ)=>{if(selectedAssessmentActivity?.assessmentPublished){setMcqError('This assessment has been published and can no longer be edited.');return;}setEditingMCQId(question.id);setMcqPrompt(question.prompt);setMcqKind(question.kind||'single');setMcqMatchingPairs(question.matchingPairs?.length?question.matchingPairs:[{left:'',right:''},{left:'',right:''},{left:'',right:''}]);setMcqCorrectText(question.correctText||'');setMcqCorrectIndices((question.correctIndices||[question.correctIndex]).filter((v):v is number=>typeof v==='number'));setMcqOptions(question.kind==='true_false'?['True','False']: [...question.options,'','',''].slice(0,4));setMcqCorrectIndex(question.correctIndex??0);setMcqExplanation(question.explanation||'');setMcqPoints(String(question.points));setMcqTopic(question.topic||'');setMcqDifficulty(question.difficulty||'Moderate');setMcqStationTitle(question.stationTitle||'');setMcqStationInstructions(question.stationInstructions||'');setMcqStationDuration(question.stationDuration||5);setMcqChecklistItems(question.checklistItems?.length?question.checklistItems:['','']);setMcqImageData(question.imageData||'');setMcqError('');};
 const cancelEditMCQ=()=>{setEditingMCQId(null);setMcqKind('single');setMcqMatchingPairs([{left:'',right:''},{left:'',right:''},{left:'',right:''}]);setMcqCorrectText('');setMcqCorrectIndices([0]);setMcqPrompt('');setMcqOptions(['','','','']);setMcqCorrectIndex(0);setMcqExplanation('');setMcqPoints('1');setMcqTopic('');setMcqDifficulty('Moderate');setMcqStationTitle('');setMcqStationInstructions('');setMcqStationDuration(5);setMcqChecklistItems(['','']);setMcqImageData('');setMcqError('');};

const saveMCQQuestion=async()=>{
 if(selectedAssessmentActivity?.assessmentPublished){
  setMcqError('This assessment has been published and can no longer be edited.');
  return;
 }

 const prompt=mcqPrompt.trim();
 const rawOptions=mcqKind==='true_false'?['True','False']:mcqOptions.map(o=>o.trim());
 const selectedRaw=mcqKind==='multiple'?mcqCorrectIndices:[mcqCorrectIndex];
 const matchingPairs=mcqMatchingPairs.map(pair=>({left:pair.left.trim(),right:pair.right.trim()}));

 if(!prompt){setMcqError('Enter the question first.');return;}
 if(mcqKind==='matching'&&(matchingPairs.length<2||matchingPairs.some(pair=>!pair.left||!pair.right))){setMcqError('Complete at least two matching pairs.');return;}
 if(mcqKind==='image_identification'&&!mcqImageData){setMcqError('Upload an image for this identification question.');return;}
 if(['fill_blank','image_identification'].includes(mcqKind)&&!mcqCorrectText.trim()){setMcqError('Enter the exact accepted answer for the blank.');return;}
 if(!['matching','fill_blank','practical','image_identification'].includes(mcqKind)&&rawOptions.filter(Boolean).length<2){setMcqError('Add at least two answer options.');return;}
 if(mcqKind==='multiple'&&(!selectedRaw.length||selectedRaw.some(i=>!rawOptions[i])||selectedRaw.length<2)){setMcqError('Select at least two correct answers.');return;}
 if(!['matching','fill_blank','practical','image_identification'].includes(mcqKind)&&mcqKind!=='multiple'&&(!selectedRaw.length||selectedRaw.some(i=>!rawOptions[i]))){setMcqError('Select the correct answer.');return;}

 const options=rawOptions.filter(Boolean);
 if(new Set(options.map(o=>o.toLowerCase())).size!==options.length){setMcqError('Each answer option must be different.');return;}

 const selectedCorrect=selectedRaw.map(i=>rawOptions.slice(0,i).filter(Boolean).length);

 const item:LocalMCQ={
  id:editingMCQId||`mcq-${Date.now()}`,
  activityId:assessmentActivityId||'',
  createdBy:editingMCQId?mcqQuestions.find(q=>q.id===editingMCQId)?.createdBy:undefined,
  prompt,
  options,
  correctIndex:selectedCorrect[0]||0,
  correctIndices:selectedCorrect,
  kind:mcqKind,
  matchingPairs:mcqKind==='matching'?matchingPairs:undefined,
  correctText:['fill_blank','image_identification'].includes(mcqKind)?mcqCorrectText.trim():undefined,
  stationTitle:['practical','image_identification'].includes(mcqKind)?mcqStationTitle.trim():undefined,
  stationInstructions:mcqKind==='practical'?mcqStationInstructions.trim():undefined,
  stationDuration:['practical','image_identification'].includes(mcqKind)?Math.max(1,mcqStationDuration):undefined,
  checklistItems:mcqKind==='practical'?mcqChecklistItems.map(x=>x.trim()).filter(Boolean):undefined,
  imageData:['practical','image_identification'].includes(mcqKind)?mcqImageData||undefined:undefined,
  explanation:mcqExplanation.trim(),
  points:Math.max(1,Number(mcqPoints)||1),
  topic:mcqTopic.trim(),
  difficulty:mcqDifficulty,
  createdAt:editingMCQId?(mcqQuestions.find(q=>q.id===editingMCQId)?.createdAt||new Date().toISOString()):new Date().toISOString()
 };

 // Verify the author before saving either a cloud or local question.
 const {data:{user},error:userError}=await supabase.auth.getUser();

 if(userError||!user){
  setMcqError('Your session could not be verified. Please sign in again.');
  return;
 }

 item.createdBy=user.id;

 // Keep image-bearing questions local until Google Drive integration is ready.
 if(!item.imageData){
  const {error:saveError}=await supabase
   .from('vault_mcq_questions')
   .upsert({
    id:item.id,
    activity_id:item.activityId,
    created_by:item.createdBy??user.id,
    prompt:item.prompt,
    options:item.options,
    correct_index:item.correctIndex,
    correct_indices:item.correctIndices??[],
    kind:item.kind??'single',
    station_title:item.stationTitle??null,
    station_instructions:item.stationInstructions??null,
    station_duration:item.stationDuration??null,
    checklist_items:item.checklistItems??[],
    image_path:item.imagePath??null,
    matching_pairs:item.matchingPairs??[],
    correct_text:item.correctText??null,
    explanation:item.explanation,
    points:item.points,
    topic:item.topic??null,
    difficulty:item.difficulty??'Moderate',
    created_at:item.createdAt
   },{onConflict:'id'});

  if(saveError){
   console.error('Question cloud save failed:',saveError);
   setMcqError(`Could not save question to the cloud: ${saveError.message}`);
   return;
  }
 }

 const next=editingMCQId
  ?mcqQuestions.map(q=>q.id===editingMCQId?item:q)
  :[...mcqQuestions,item];

 persistMCQQuestions(next);

 const owningActivity=groupActivities.find(a=>a.id===assessmentActivityId);
 if(owningActivity){
  persistActivities(groupActivities.map(a=>a.id===assessmentActivityId
   ?{...a,questionCount:next.filter(q=>q.activityId===assessmentActivityId).length}
   :a
  ));
 }

 cancelEditMCQ();

 setNotice(
  item.imageData
   ?'Question saved on this device. Image cloud sync will be added with Google Drive.'
   :editingMCQId?'Question changes saved.':'Question saved to this activity.'
 );
};
const publishAssessment=async()=>{
 if(!selectedAssessmentActivity){
  setMcqError('Select an assessment first.');
  return;
 }
 if(selectedAssessmentActivity.assessmentPublished){
  setMcqError('This assessment has already been published.');
  return;
 }
 if(questionsForAssessment.length===0){
  setMcqError('Add at least one question before publishing this assessment.');
  return;
 }

 const title=activityTitle.trim();
 if(!title){
  setActivityFormError('Enter an assessment title.');
  return;
 }

 const startDate=new Date(`${activityDate}T${activityTime}:00`);
 if(!Number.isFinite(startDate.getTime())){
  setActivityFormError('Enter a valid start date and time.');
  return;
 }

 let closeDate:Date|null=null;
 if(activityOwner==='group'){
  if(!activityCloseDate||!activityCloseTime){
   setActivityFormError('Set a closing date and time for this group assessment.');
   return;
  }
  closeDate=new Date(`${activityCloseDate}T${activityCloseTime}:00`);
  if(!Number.isFinite(closeDate.getTime())||closeDate<=startDate){
   setActivityFormError('The closing date and time must be later than the scheduled start.');
   return;
  }
 }

 setActivityFormError('');
 setMcqError('');

 const {data:{user},error:userError}=await supabase.auth.getUser();
 if(userError||!user){
  setMcqError('Your session could not be verified. Please sign in again.');
  return;
 }

 const shareCode=activityOwner==='group'&&activityAccess==='share_link'
  ?selectedAssessmentActivity.shareCode||`${Math.random().toString(36).slice(2,8)}${Date.now().toString(36).slice(-4)}`
  :null;

 const attempts=activityAttempts==='unlimited'
  ?null
  :Number(activityAttempts==='custom'?activityCustomAttempts:activityAttempts);

 const activityValues={
  title,
  description:activityDescription.trim(),
  course:activityCourse.trim(),
  scheduled_at:startDate.toISOString(),
  closes_at:closeDate?.toISOString()??null,
  duration:activityDuration,
  access:activityOwner==='personal'?'group_only':activityAccess,
  status:'published',
  assessment_published:true,
  share_code:shareCode,
  question_count:questionsForAssessment.length,
  attempts,
  unlimited_attempts:activityAttempts==='unlimited',
  shuffle:activityShuffle,
  feedback:activityFeedback
 };

 const {data:updatedActivity,error:updateError}=await supabase
  .from('vault_group_activities')
  .update(activityValues)
  .eq('id',selectedAssessmentActivity.id)
  .eq('owner_id',user.id)
  .select('*')
  .single();

 if(updateError||!updatedActivity){
  console.error('Assessment publishing failed:',updateError);
  setMcqError(`Could not publish assessment: ${updateError?.message??'No activity was updated.'}`);
  return;
 }

 const updatedLocal:LocalActivity={
  ...selectedAssessmentActivity,
  title:updatedActivity.title,
  description:updatedActivity.description??'',
  course:updatedActivity.course??'',
  scheduledAt:updatedActivity.scheduled_at,
  closesAt:updatedActivity.closes_at??undefined,
  duration:Number(updatedActivity.duration),
  access:updatedActivity.access as LocalActivity['access'],
  status:'published',
  assessmentPublished:true,
  shareCode:updatedActivity.share_code??undefined,
  questionCount:Number(updatedActivity.question_count??questionsForAssessment.length),
  attempts:activityAttempts==='unlimited'?'unlimited':attempts??1,
  shuffle:Boolean(updatedActivity.shuffle),
  feedback:updatedActivity.feedback as LocalActivity['feedback']
 };

 const nextActivities=groupActivities.map(activity=>
  activity.id===updatedLocal.id?updatedLocal:activity
 );
 safeSetItem('vault-group-activities',nextActivities);
 setGroupActivities(nextActivities);

 const endDate=new Date(startDate.getTime()+activityDuration*60000);
 const timeText=(d:Date)=>`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
 const calendarItem:VaultEvent={
  id:`${activityOwner}-event-${updatedLocal.id}`,
  title:activityOwner==='group'?`${title} Ã‚Â· Group`:title,
  date:localDateKey(startDate),
  start:timeText(startDate),
  end:timeText(endDate),
  category:activityOwner==='group'?'Group':'Study',
  location:'',
  notes:`${activityOwner==='group'?'Group assessment':'Personal assessment'} | ${activityCourse.trim()} | ${updatedLocal.format}${activityDescription.trim()?`\n${activityDescription.trim()}`:''}`,
  recurrence:'none',
  reminderMinutes:[defaultReminder]
 };

 saveCalendarEvents([
  ...calendarEvents.filter(event=>event.id!==calendarItem.id),
  calendarItem
 ]);
 setSelectedDate(localDateKey(startDate));
 setCalendarMonth(new Date(startDate.getFullYear(),startDate.getMonth(),1));

 setNotice('Assessment published to Vault. Questions are now locked.');
 setShowActivityEditor(false);
 setShowAssessmentBuilder(false);
 setGroupRefreshKey(current=>current+1);
};
 const moveMCQQuestion=async(id:string,direction:-1|1)=>{
  if(selectedAssessmentActivity?.assessmentPublished)return;

  const ordered=[...questionsForAssessment];
  const index=ordered.findIndex(q=>q.id===id);
  const target=index+direction;

  if(index<0||target<0||target>=ordered.length)return;

  [ordered[index],ordered[target]]=[ordered[target],ordered[index]];

  const {data:{user},error:authError}=await supabase.auth.getUser();

  if(authError||!user){
    setNotice('Please sign in again before changing question order.');
    return;
  }

  for(let position=0;position<ordered.length;position++){
    const question=ordered[position];

    if(question.imageData)continue;

    const {data,error}=await supabase
      .from('vault_mcq_questions')
      .update({sort_order:position})
      .eq('id',question.id)
      .select('id')
      .maybeSingle();

    if(error||!data){
      console.error('Could not save question order:',error);
      setNotice('Could not save question order. Please try again.');
      return;
    }
  }

  let cursor=0;
  const next=mcqQuestions.map(q=>
    q.activityId===assessmentActivityId?ordered[cursor++]:q
  );

  persistMCQQuestions(next);
  setNotice('Question order updated.');
};

const deleteMCQQuestion=async(id:string)=>{
 if(selectedAssessmentActivity?.assessmentPublished){
  setMcqError('This assessment has been published and can no longer be edited.');
  return;
 }

 const question=mcqQuestions.find(q=>q.id===id);
 if(!question)return;

 if(editingMCQId===id)cancelEditMCQ();

 // Image-bearing questions may not have a cloud record yet.
 if(!question.imageData){
  const {data:{user},error:userError}=await supabase.auth.getUser();

  if(userError||!user){
   setMcqError('Your session could not be verified. Please sign in again.');
   return;
  }

  const {error:deleteError}=await supabase
   .from('vault_mcq_questions')
   .delete()
   .eq('id',id);

  if(deleteError){
   console.error('Question cloud deletion failed:',deleteError);
   setMcqError(`Could not delete question from the cloud: ${deleteError.message}`);
   return;
  }
 }

 const next=mcqQuestions.filter(q=>q.id!==id);
 persistMCQQuestions(next);

 persistActivities(groupActivities.map(a=>a.id===assessmentActivityId
  ?{...a,questionCount:next.filter(q=>q.activityId===assessmentActivityId).length}
  :a
 ));

 setNotice('Question removed from this activity.');
};


const startMCQAttempt=async(activity:LocalActivity)=>{
 if(!activity||activity.status!=='published'){
  setNotice('Publish the activity before starting a practice attempt.');
  return;
 }

 if(!supportedAssessmentFormats.includes(activity.format)){
  setNotice('Question entry and practice are not yet available for this activity format.');
  return;
 }

 const used=mcqAttempts.filter(a=>a.activityId===activity.id).length;

 if(activity.attempts!=='unlimited'&&used>=activity.attempts){
  setNotice('You have used all attempts allowed for this activity.');
  return;
 }

 const {data,error}=await supabase.rpc('get_vault_assessment_questions',{
  p_activity_id:activity.id
 });

 if(error){
  console.error('Could not retrieve assessment questions:',error);
  setNotice('Questions could not be loaded. Check your access or try again.');
  return;
 }

 const payload=data as {questions?:Record<string,unknown>[]} | null;
 const rows=payload?.questions??[];

 const questions:LocalMCQ[]=rows.map(row=>({
  id:String(row.id),
  activityId:String(row.activity_id),
  prompt:String(row.prompt??''),
  options:Array.isArray(row.options)?row.options as string[]:[],
  kind:row.kind as LocalMCQ['kind'],
  stationTitle:row.station_title as string|undefined,
  stationInstructions:row.station_instructions as string|undefined,
  stationDuration:row.station_duration==null?undefined:Number(row.station_duration),
  checklistItems:Array.isArray(row.checklist_items)?row.checklist_items as string[]:undefined,
  imagePath:row.image_path as string|undefined,
  points:Number(row.points??1),
  topic:row.topic as string|undefined,
  difficulty:row.difficulty as LocalMCQ['difficulty'],
  matchingLeft:Array.isArray(row.matching_left)?row.matching_left as string[]:undefined,
  matchingChoices:Array.isArray(row.matching_choices)?row.matching_choices as string[]:undefined,
  createdAt:new Date().toISOString()
 }));

 if(!questions.length){
  setNotice('No questions are currently available for this assessment.');
  return;
 }

 const order=questions.map(q=>q.id);

 if(activity.shuffle&&activity.format!=='Steeplechase'){
  order.sort(()=>Math.random()-.5);
 }

 setAttemptQuestions(questions);
 setAttemptQuestionOrder(order);
 setAttemptAnswers({});
 setAttemptResult(null);
 setAttemptStartedAt(Date.now());
 setAttemptSecondsLeft(Math.max(1,activity.duration)*60);
 setShowAssessmentAttempt(true);
};
const submitMCQAttempt=useCallback(async()=>{
 const activity=selectedAssessmentActivity;
 if(!activity)return;

 const {data:{user},error:authError}=await supabase.auth.getUser();

 if(authError||!user){
  setNotice('Please sign in again before submitting this assessment.');
  return;
 }

 const submittedAt=new Date();
 const elapsedSeconds=attemptStartedAt
  ?Math.max(0,Math.floor((submittedAt.getTime()-attemptStartedAt)/1000))
  :0;

 const attemptId='attempt-'+Date.now();

 const {data,error}=await supabase.rpc(
  'submit_vault_assessment_attempt',
  {
   p_activity_id:activity.id,
   p_attempt_id:attemptId,
   p_started_at:attemptStartedAt
    ?new Date(attemptStartedAt).toISOString()
    :null,
   p_elapsed_seconds:elapsedSeconds,
   p_duration_seconds:Math.max(1,activity.duration)*60,
   p_question_order:attemptQuestionOrder,
   p_answers:attemptAnswers
  }
 );

 if(error){
  console.error('Could not submit assessment:',error);
  setNotice(error.message||'Your attempt could not be saved. Please try again.');
  return;
 }

 const result:LocalMCQAttempt={
  id:String(data.id),
  activityId:activity.id,
  startedAt:attemptStartedAt
   ?new Date(attemptStartedAt).toISOString()
   :undefined,
  submittedAt:String(data.submitted_at),
  elapsedSeconds,
  durationSeconds:Math.max(1,activity.duration)*60,
  questionOrder:[...attemptQuestionOrder],
  answers:attemptAnswers,
  score:Number(data.score),
  total:Number(data.total)
 };

 persistMCQAttempts([...mcqAttempts,result]);
 setAttemptResult(result);
 setAttemptStartedAt(null);
 setNotice('Practice submitted: '+result.score+'/'+result.total+' marks.');
},[
 selectedAssessmentActivity,
 attemptQuestionOrder,
 attemptAnswers,
 mcqAttempts,
 attemptStartedAt
]);const finishGroupAssessment=async()=>{
 const activity=selectedAssessmentActivity;
 if(!activity||activity.ownerType!=='group'||activity.attempts!=='unlimited')return;
 setFinishingAssessment(true);
 const {error}=await supabase.rpc('finish_vault_group_assessment',{p_activity_id:activity.id});
 setFinishingAssessment(false);
 if(error){
  console.error('Could not finish group assessment:',error);
  setNotice('Could not finish the assessment. Please try again.');
  return;
 }
 setNotice('Assessment finished. Your group results will be available when everyone has finished or the closing time is reached.');
 setGroupRefreshKey(current=>current+1);
};
const reviewMCQAttempt=(attempt:LocalMCQAttempt)=>{
 const activity=groupActivities.find(a=>a.id===attempt.activityId);
 if(!activity)return;

 setAssessmentActivityId(activity.id);
 setAttemptQuestionOrder(
  attempt.questionOrder?.length
   ?attempt.questionOrder
   :mcqQuestions.filter(q=>q.activityId===activity.id).map(q=>q.id)
 );
 setAttemptAnswers(attempt.answers||{});
 setAttemptResult(attempt);
 setAttemptStartedAt(null);
 setShowAssessmentBuilder(false);
 setShowAssessmentAttempt(true);
};

 useEffect(()=>{if(!showAssessmentAttempt||!attemptStartedAt||attemptResult)return;const timer=window.setInterval(()=>{const elapsed=Math.floor((Date.now()-attemptStartedAt)/1000);const duration=Math.max(1,selectedAssessmentActivity?.duration||1)*60;setAttemptSecondsLeft(Math.max(0,duration-elapsed));},1000);return()=>window.clearInterval(timer);},[showAssessmentAttempt,attemptStartedAt,attemptResult,selectedAssessmentActivity?.duration]);
 useEffect(()=>{if(showAssessmentAttempt&&attemptStartedAt&&!attemptResult&&attemptSecondsLeft===0)submitMCQAttempt();},[showAssessmentAttempt,attemptStartedAt,attemptResult,attemptSecondsLeft,submitMCQAttempt]);

const createLocalGroup=async()=>{
  const name=groupName.trim();

  if(!name){
    setNotice('Give your group a name first.');
    return;
  }

  if(!accessState.userId){
    setNotice('Please sign in before creating a group.');
    return;
  }

  if(vaultGroups.some(g=>g.name.toLowerCase()===name.toLowerCase())){
    setNotice('You already have a group with that name.');
    return;
  }

  if(groupStage!==accessState.learningStage){
    setNotice('You can only create groups for your selected learning stage.');
    return;
  }

  setNotice('Creating your group...');

  const {data,error}=await supabase
    .from('vault_groups')
    .insert({
      name,
      description:groupDescription.trim(),
      learning_stage:groupStage,
      courses:[],
      visibility:groupVisibility,
      created_by:accessState.userId,
      manager_id:accessState.userId
    })
    .select('*')
    .single();

  if(error){
    setNotice(`Could not create group: ${error.message}`);
    return;
  }

  const created:LocalGroup={
    id:data.id,
    name:data.name,
    description:data.description||'',
    learningStage:data.learning_stage,
    courses:data.courses||[],
    visibility:data.visibility,
    createdAt:data.created_at,
    members:[accessState.userId],
    managerId:data.manager_id||accessState.userId,
    managerIds:[accessState.userId]
  };

  setVaultGroups(current=>[...current,created]);
  setActiveGroupId(data.id);
  setShowGroupEditor(false);
  setGroupName('');
  setGroupDescription('');
  setNotice('Group created successfully. You are its manager.');
};
const createGroupInvite=async()=>{
 if(!activeGroup){
  setNotice('Choose a group first.');
  return;
 }

 setMembershipLoading(true);

 const {data,error}=await supabase.rpc('create_vault_group_invite',{
  p_group_id:activeGroup.id,
  p_expires_in_amount:inviteNeverExpires?null:Number(inviteExpiryAmount),
  p_expires_in_unit:inviteExpiryUnit,
  p_max_uses:inviteReusable?null:1
});

 setMembershipLoading(false);

 if(error){
  setNotice(`Could not create invite: ${error.message}`);
  return;
 }

 const invite=data?.[0];

 if(!invite?.invite_code){
  setNotice('The invite was created, but no code was returned.');
  return;
 }

 const {data:savedInvite,error:inviteLoadError}=await supabase
  .from('vault_group_invites')
  .select('id,group_id,invite_code,expires_at,revoked_at,max_uses,use_count')
  .eq('invite_code',invite.invite_code)
  .single();

 if(inviteLoadError||!savedInvite){
  setNotice('Invitation created, but could not refresh its details. Reload the group to view it.');
  return;
 }

 setGroupInvites(current=>[
  savedInvite,
  ...current.filter(existing=>existing.id!==savedInvite.id)
 ]);

 setNotice(`Invitation created: ${invite.invite_code}`);
};

const revokeGroupInvite=async(inviteId:string)=>{
 if(!window.confirm('Revoke this invitation? It will no longer be usable.')) return;

 setMembershipLoading(true);

 const {error}=await supabase.rpc('revoke_vault_group_invite',{
  p_invite_id:inviteId
 });

 setMembershipLoading(false);

 if(error){
  setNotice(`Could not revoke invitation: ${error.message}`);
  return;
 }

 setGroupInvites(current=>current.map(invite=>
  invite.id===inviteId
   ? {...invite,revoked_at:new Date().toISOString()}
   : invite
 ));

 setNotice('Invitation revoked successfully.');
};

const acceptGroupInvite=async()=>{
 const code=inviteCode.trim();

 if(!code){
  setNotice('Enter an invitation code first.');
  return;
 }

 setMembershipLoading(true);

 const {data,error}=await supabase.rpc('accept_vault_group_invite',{
  p_invite_code:code
 });

 setMembershipLoading(false);

 if(error){
  setNotice(`Could not join group: ${error.message}`);
  return;
 }

 setInviteCode('');
 setActiveGroupId(data);
 setNotice('You joined the group successfully.');
 setGroupRefreshKey(current=>current+1);
};
const requestGroupMembership=async(groupId:string)=>{
 setMembershipLoading(true);

 const {error}=await supabase.rpc('request_vault_group_membership',{
  p_group_id:groupId,
  p_message:''
 });

 setMembershipLoading(false);

 if(error){
  setNotice(`Could not request membership: ${error.message}`);
  return;
 }

 setNotice('Your join request has been sent to the group manager.');
};

const reviewGroupJoinRequest=async(
 requestId:string,
 decision:'approved'|'rejected'
)=>{
 setMembershipLoading(true);

 const {error}=await supabase.rpc('review_vault_group_join_request',{
  p_request_id:requestId,
  p_decision:decision
 });

 setMembershipLoading(false);

 if(error){
  setNotice(`Could not review request: ${error.message}`);
  return;
 }

 setNotice(decision==='approved'?'Membership request approved.':'Membership request declined.');
 setGroupRefreshKey(current=>current+1);
};
const removeGroupMember=async(memberId:string,memberName:string)=>{
 if(!activeGroup||!activeGroup.managerIds.includes(accessState.userId??'')||memberId===accessState.userId)return;
 if(!window.confirm(`Remove "${memberName}" from "${activeGroup.name}"? They will lose access to this group.`))return;
 setMembershipLoading(true);
 const {error}=await supabase.rpc('remove_vault_group_member',{
  p_group_id:activeGroup.id,
  p_member_id:memberId
 });
 setMembershipLoading(false);
 if(error){setNotice(`Could not remove member: ${error.message}`);return;}
 setNotice(`${memberName} was removed from the group.`);
 setGroupRefreshKey(current=>current+1);
};

const changeGroupManager=async(memberId:string,makeManager:boolean)=>{
 if(!activeGroup||!activeGroup.managerIds.includes(accessState.userId??''))return;

 const member=groupMemberDetails.find(m=>m.user_id===memberId);
 if(!member)return;
 const action=makeManager?'Promote':'Demote';
 if(!window.confirm(`${action} ${member.display_name||'this member'} ${makeManager?'to manager':'from manager'}?`))return;
 setMembershipLoading(true);
 const {error}=await supabase.rpc('set_vault_group_manager',{
  p_group_id:activeGroup.id,
  p_member_id:memberId,
  p_make_manager:makeManager
 });
 setMembershipLoading(false);
 if(error){setNotice(`Could not ${action.toLowerCase()} member: ${error.message}`);return;}
 setNotice(makeManager?'Manager added successfully.':'Manager role removed.');
 setGroupRefreshKey(current=>current+1);
};
const leaveActiveGroup=async()=>{
 if(!activeGroup)return;
 if(activeGroup.managerIds.includes(accessState.userId??'')&&activeGroup.managerIds.length<=1){setNotice('You are the only manager. Promote another member before leaving.');return;}
 if(!window.confirm(`Leave "${activeGroup.name}"? You will lose access to its group activities.`))return;
 setMembershipLoading(true);
 const {error}=await supabase.rpc('leave_vault_group',{p_group_id:activeGroup.id});
 setMembershipLoading(false);
 if(error){setNotice(`Could not leave group: ${error.message}`);return;}
 setActiveGroupId(null);
 setNotice('You have left the group.');
 setGroupRefreshKey(current=>current+1);
};

const deleteActiveGroup=async()=>{
 if(!activeGroup||!activeGroup.managerIds.includes(accessState.userId??''))return;

 if(!window.confirm(`Permanently delete "${activeGroup.name}"? This cannot be undone.`))return;
 setMembershipLoading(true);
 const {error}=await supabase.rpc('delete_vault_group',{p_group_id:activeGroup.id});
 setMembershipLoading(false);
 if(error){setNotice(`Could not delete group: ${error.message}`);return;}
 setActiveGroupId(null);
 setNotice('Group deleted successfully.');
 setGroupRefreshKey(current=>current+1);
};

 const createLocalActivity=async(publish:boolean,openBuilder=false)=>{
 const group=activityOwner==='group'
  ?vaultGroups.find(g=>g.id===activeGroupId)
  :null;

 if(activityOwner==='group'&&!group){
  setNotice('Choose a group first.');
  return;
 }

 const title=activityTitle.trim();

 if(!title){
  const message='Add an activity title and try again.';
  setActivityTitleError('An activity title is required.');
  setActivityFormError(message);
  return;
 }

 if(activityAttempts==='custom'&&
  (!Number.isInteger(Number(activityCustomAttempts))||
   Number(activityCustomAttempts)<1||
   Number(activityCustomAttempts)>1000)){
  setActivityFormError('Enter a whole-number attempt limit between 1 and 1,000.');
  return;
 }

 setActivityTitleError('');
 setActivityFormError('');

 const {data:{user},error:userError}=await supabase.auth.getUser();

 if(userError||!user){
  setNotice('Your session could not be verified. Please sign in again.');
  return;
 }

 const startDate=openBuilder?new Date():new Date(`${activityDate}T${activityTime}:00`);
 let closeDate:Date|null=null;

 if(!openBuilder&&activityOwner==='group'){
  if(activityCloseDate&&activityCloseTime){
   closeDate=new Date(`${activityCloseDate}T${activityCloseTime}:00`);
   if(!Number.isFinite(closeDate.getTime())||closeDate<=startDate){
    setActivityFormError('The closing date and time must be later than the scheduled start.');
    return;
   }
  }else if(publish){
   setActivityFormError('Set a closing date and time before publishing a group activity.');
   return;
  }
 }

 const shareCode=
  activityOwner==='group'&&activityAccess==='share_link'
   ?`${Math.random().toString(36).slice(2,8)}${Date.now().toString(36).slice(-4)}`
   :null;

 const activityValues={
 group_id:group?.id??null,
 title,
 description:activityDescription.trim(),
 format:activityFormat,
 course:activityCourse.trim(),
 scheduled_at:startDate.toISOString(),
 closes_at:closeDate?.toISOString()??null,
 duration:activityDuration,
 access:activityOwner==='personal'?'group_only':activityAccess,
 status:publish?'published':'draft',
 assessment_published:false,
 share_code:shareCode,
 question_count:activityQuestionCount,
 attempts:activityAttempts==='unlimited'?null:Number(activityAttempts==='custom'?activityCustomAttempts:activityAttempts),
unlimited_attempts:activityAttempts==='unlimited',
 shuffle:activityShuffle,
 feedback:activityFeedback
};

let activityRow:any=null;
let activityError:any=null;

if(activityDraftId){
 const result=await supabase
  .from('vault_group_activities')
  .update(activityValues)
  .eq('id',activityDraftId)
  .eq('owner_id',user.id)
  .eq('status','draft')
.eq('assessment_published',false)
.select('*')
  .single();

 activityRow=result.data;
 activityError=result.error;
}else{
 const result=await supabase
  .from('vault_group_activities')
  .insert({
   ...activityValues,
   owner_id:user.id
  })
  .select('*')
  .single();

 activityRow=result.data;
 activityError=result.error;
}

if(activityError||!activityRow){
 console.error('Activity save failed:',activityError);
 setNotice(`Could not save activity: ${activityError?.message??'Draft not found or no longer editable.'}`);
 return;
}

 const item:LocalActivity={
  id:activityRow.id,
  ownerId:activityRow.owner_id,
  groupId:activityRow.group_id??'__personal__',
  ownerType:activityRow.group_id===null?'personal':'group',
learningStage:activityRow.learning_stage as LearningStage,
  title:activityRow.title,
  description:activityRow.description??'',
  format:activityRow.format,
  course:activityRow.course??'',
  scheduledAt:activityRow.scheduled_at,
  closesAt:activityRow.closes_at??undefined,
  createdAt:activityRow.created_at,
  duration:Number(activityRow.duration??0),
  access:activityRow.access as LocalActivity['access'],
  status:activityRow.status as LocalActivity['status'],
  assessmentPublished:Boolean(activityRow.assessment_published),
  shareCode:activityRow.share_code??undefined,
  questionCount:Number(activityRow.question_count??0),
  attempts:activityRow.unlimited_attempts
   ?'unlimited'
   :Number(activityRow.attempts??1),
  shuffle:Boolean(activityRow.shuffle),
  feedback:activityRow.feedback as LocalActivity['feedback']
 };

  setGroupActivities(current=>{
  const next=[
   item,
   ...current.filter(activity=>activity.id!==item.id)
  ];
  safeSetItem('vault-group-activities',next);
  return next;
 });

 if(!openBuilder){
 const endDate=new Date(startDate.getTime()+activityDuration*60000);

 const timeText=(d:Date)=>
  `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;

 const calendarItem:VaultEvent={
  id:`${activityOwner}-event-${item.id}`,
  title:activityOwner==='group'?`${title} Ã‚Â· ${group!.name}`:title,
  date:localDateKey(startDate),
  start:timeText(startDate),
  end:timeText(endDate),
  category:activityOwner==='group'?'Group':'Study',
  location:'',
  notes:`${activityOwner==='group'?group!.name:'Personal assessment'} | ${activityCourse.trim()} | ${activityFormat}${activityDescription.trim()?`\n${activityDescription.trim()}`:''}`,
  recurrence:'none',
  reminderMinutes:[defaultReminder]
 };

 saveCalendarEvents([
 ...calendarEvents.filter(event=>event.id!==calendarItem.id),
 calendarItem
]);

setSelectedDate(localDateKey(startDate));
setCalendarMonth(new Date(startDate.getFullYear(),startDate.getMonth(),1));
 }

if(openBuilder){
 setActivityDraftId(item.id);
 setShowActivityEditor(false);
 openAssessmentBuilder(item);
 setNotice('Saved');
 return;
}

setActivityDraftId(null);
setActivityEditorStage('details');
setShowActivityEditor(false);
setActivityTitle('');
setActivityTitleError('');
setActivityDescription('');
setActivityCloseDate('');
setActivityCloseTime('');

setNotice(
 publish
  ?'Activity details published to your Vault account. Assessment questions and attempts are not yet shared.'
  :'Activity draft saved to your Vault account.'
);
};
 const groupCourseOptions=groupStage==='Preclinicals'?['Anatomy','Physiology','Biochemistry']:clinicalCourses.filter(c=>!c.archived).map(c=>c.name);
 const activeGroup=vaultGroups.find(g=>g.id===activeGroupId);
const pendingGroupRequestCount=joinRequests.filter(request=>
 vaultGroups.some(group=>
  group.id===request.group_id&&group.managerIds.includes(accessState.userId??'')
 )
).length;

 useEffect(()=>{
  let active=true;
  const loadGroupMembers=async()=>{
   if(!activeGroup||!activeGroup.members.includes(accessState.userId??'')){
    setGroupMemberDetails([]);
    return;
   }
   const {data,error}=await supabase.rpc('get_vault_group_members',{
    p_group_id:activeGroup.id
   });
   if(!active)return;
   if(error){
    setGroupMemberDetails([]);
    setNotice(`Could not load group members: ${error.message}`);
    return;
   }
   setGroupMemberDetails(data??[]);
  };
  void loadGroupMembers();
  return ()=>{active=false;};
 },[activeGroupId,groupRefreshKey,accessState.userId,supabase]);
 const filtered=useMemo(()=>courses.filter(c=>c.name.toLowerCase().includes(query.toLowerCase())),[query]);
 useEffect(()=>{if(themePreference!=='system')return;const media=window.matchMedia('(prefers-color-scheme: dark)');const update=()=>{const next=media.matches?'dark':'light';setTheme(next);document.documentElement.dataset.theme=next;document.documentElement.style.colorScheme=next;};update();media.addEventListener?.('change',update);return()=>media.removeEventListener?.('change',update);},[themePreference]);
 const [todayLabel,setTodayLabel]=useState('');

useEffect(()=>{
 const updateDate=()=>{
  setTodayLabel(new Date().toLocaleDateString('en-GB',{
   weekday:'long',
   day:'numeric',
   month:'long',
   year:'numeric'
  }).toUpperCase());
 };
 updateDate();
 const interval=window.setInterval(updateDate,60000);
 return ()=>window.clearInterval(interval);
},[]);

const greet = new Date().getHours()<12?'Good morning':new Date().getHours()<17?'Good afternoon':'Good evening';
 const go=(s:Section)=>{setSection(s);setNotice('')};
 const applyThemePreference=(preference:'system'|'light'|'dark')=>{
  const next=preference==='system'
    ?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')
    :preference;

  const root=document.documentElement;

  setThemePreference(preference);
  window.localStorage.setItem('vault-theme',preference);

  if(next===theme)return;

  root.classList.add('theme-transitioning');

  // Trigger the icon animation immediately.
  setIconTheme(next);

  // Let the icon morph before changing the page.
  window.setTimeout(()=>{
    setTheme(next);
    root.dataset.theme=next;
    root.style.colorScheme=next;
  },350);

  window.setTimeout(()=>{
    root.classList.remove('theme-transitioning');
  },850);
};

const toggleTheme=()=>applyThemePreference(theme==='dark'?'light':'dark');

const exportPersonalBackup=async()=>{
 if(!isReady||!accessState.signedIn||!accessState.userId){
  setNotice('Your Vault data is not ready or your account is not signed in. Please try again.');
  return;
 }

 const requiredKeys=[
  'vault-calendar-events',
  'vault-calendar-reminder-settings',
  'vault-clinical-catalogue',
  'vault-group-activities',
  'vault-mcq-questions',
  'vault-mcq-attempts',
  'vault-primary-stage',
  'vault-theme'
 ];

 const blockedKeys=requiredKeys.filter(key=>quarantinedKeysRef.current.has(key));
 if(blockedKeys.length){
  setNotice(`Backup paused. Recover these protected data items first: ${blockedKeys.join(', ')}`);
  return;
 }

 try{
  const {data:{user},error:userError}=await supabase.auth.getUser();

  if(userError||!user||user.id!==accessState.userId){
   setNotice('Your session could not be verified. Please sign in again.');
   return;
  }

  const personalActivities=groupActivities.filter(
   activity=>activity.ownerType==='personal'||activity.groupId==='__personal__'
  );
  const personalActivityIds=new Set(personalActivities.map(activity=>activity.id));

  const backup={
   format:'vault-personal-backup',
   version:1,
   createdAt:new Date().toISOString(),
   accountId:user.id,
   data:{
    calendarEvents,
    reminderSettings:{
     enabled:remindersEnabled,
     defaultReminder
    },
    clinicalCatalogue:clinicalCourses,
    personalActivities,
    personalQuestions:mcqQuestions.filter(question=>personalActivityIds.has(question.activityId)),
    personalAttempts:mcqAttempts.filter(attempt=>personalActivityIds.has(attempt.activityId)),
    preferences:{
     primaryStage:stage,
     theme:themePreference
    }
   }
  };

  const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;
  link.download=`vault-personal-backup-${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);

  setNotice('Your personal Vault backup has been downloaded.');
 }catch(error){
  console.error('[Vault Backup] Export failed:',error);
  setNotice('Backup failed. Your Vault data has not been changed. Please try again.');
 }
};
const handleRestoreBackupFile=async(file:File|null)=>{
 setRestoreBackupError('');
 setRestoreBackupPreview(null);
 setRestoreBackupData(null);
 setRestoreBackupName('');

 if(!file)return;
 if(!isReady||!accessState.signedIn||!accessState.userId||cloudSyncLoading){
  setRestoreBackupError('Vault is not ready. Wait for your account data to finish loading.');
  return;
 }
 if(restoreBackupBusy)return;
 if(file.size>25*1024*1024){
  setRestoreBackupError('This backup is larger than the 25 MB limit.');
  return;
 }

 const requiredKeys=[
  'vault-calendar-events',
  'vault-calendar-reminder-settings',
  'vault-clinical-catalogue',
  'vault-group-activities',
  'vault-mcq-questions',
  'vault-mcq-attempts',
  'vault-primary-stage',
  'vault-theme'
 ];
 const blockedKeys=requiredKeys.filter(key=>quarantinedKeysRef.current.has(key));
 if(blockedKeys.length){
  setRestoreBackupError(`Restore paused. Recover these protected data items first: ${blockedKeys.join(', ')}`);
  return;
 }

 try{
  const parsed:unknown=JSON.parse(await file.text());
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)){
   throw new Error('The file does not contain a valid Vault backup.');
  }
  const backup=parsed as Record<string,unknown>;
  if(backup.format!=='vault-personal-backup'||backup.version!==1){
   throw new Error('Unsupported backup format or version.');
  }
  if(typeof backup.accountId!=='string'||backup.accountId!==accessState.userId){
   throw new Error('This backup belongs to a different account.');
  }
  if(typeof backup.createdAt!=='string'||Number.isNaN(Date.parse(backup.createdAt))){
   throw new Error('The backup creation date is missing or invalid.');
  }
  if(!backup.data||typeof backup.data!=='object'||Array.isArray(backup.data)){
   throw new Error('The backup data section is missing or invalid.');
  }

  const data=backup.data as Record<string,unknown>;
  const collections=[
   ['calendarEvents','vault-calendar-events'],
   ['clinicalCatalogue','vault-clinical-catalogue'],
   ['personalActivities','vault-group-activities'],
   ['personalQuestions','vault-mcq-questions'],
   ['personalAttempts','vault-mcq-attempts']
  ] as const;

  for(const [field,key] of collections){
   const records=data[field];
   if(!Array.isArray(records)||!records.every(item=>validateRecord(key,item))){
    throw new Error(`The ${field} section contains missing or invalid records.`);
   }
   const ids=records.map(item=>(item as {id:string}).id);
   if(new Set(ids).size!==ids.length){
    throw new Error(`The ${field} section contains duplicate record IDs.`);
   }
  }

  const activities=data.personalActivities as LocalActivity[];
  if(!activities.every(item=>item.ownerType==='personal'||item.groupId==='__personal__')){
   throw new Error('The backup contains a non-personal activity. No data has been restored.');
  }
  const activityIds=new Set(activities.map(item=>item.id));

  const questions=data.personalQuestions as LocalMCQ[];
  if(!questions.every(item=>activityIds.has(item.activityId))){
   throw new Error('A question refers to an activity that is not included in this personal backup.');
  }

  const attempts=data.personalAttempts as LocalMCQAttempt[];
  if(!attempts.every(item=>activityIds.has(item.activityId))){
   throw new Error('An attempt refers to an activity that is not included in this personal backup.');
  }

  if(!validateRecord('vault-calendar-reminder-settings',data.reminderSettings)){
   throw new Error('The reminder settings are invalid.');
  }
  if(!data.preferences||typeof data.preferences!=='object'||Array.isArray(data.preferences)){
   throw new Error('The preferences section is missing or invalid.');
  }
  const preferences=data.preferences as Record<string,unknown>;
  if(preferences.primaryStage!==undefined&&preferences.primaryStage!=='Preclinicals'&&preferences.primaryStage!=='Clinicals'){
   throw new Error('The saved learning stage is invalid.');
  }
  if(preferences.theme!==undefined&&!['system','light','dark'].includes(String(preferences.theme))){
   throw new Error('The saved theme preference is invalid.');
  }

  const existingPersonalActivities=groupActivities.filter(item=>item.ownerType==='personal'||item.groupId==='__personal__');
  const existingActivityIds=new Set(existingPersonalActivities.map(item=>item.id));
  const existingQuestionIds=new Set(mcqQuestions.map(item=>item.id));
  const existingAttemptIds=new Set(mcqAttempts.map(item=>item.id));
  const existingCalendarIds=new Set(calendarEvents.map(item=>item.id));
  const existingCatalogueIds=new Set(clinicalCourses.map(item=>item.id));

  const duplicates=
   (data.calendarEvents as VaultEvent[]).filter(item=>existingCalendarIds.has(item.id)).length+
   (data.clinicalCatalogue as ClinicalCourse[]).filter(item=>existingCatalogueIds.has(item.id)).length+
   activities.filter(item=>existingActivityIds.has(item.id)).length+
   questions.filter(item=>existingQuestionIds.has(item.id)).length+
   attempts.filter(item=>existingAttemptIds.has(item.id)).length;

  setRestoreBackupData(backup);
  setRestoreBackupName(file.name);
  setRestoreBackupPreview({
   calendarEvents:(data.calendarEvents as VaultEvent[]).length,
   clinicalCatalogue:(data.clinicalCatalogue as ClinicalCourse[]).length,
   personalActivities:activities.length,
   personalQuestions:questions.length,
   personalAttempts:attempts.length,
   duplicates
  });
 }catch(error){
  console.error('[Vault Backup] Restore validation failed:',error);
  setRestoreBackupError(error instanceof Error?error.message:'The backup could not be read or validated.');
 }
};
const confirmRestoreBackup=async()=>{
 if(restoreBackupBusy||!restoreBackupData||!restoreBackupPreview)return;
 if(!isReady||!accessState.signedIn||!accessState.userId||cloudSyncLoading){
  setRestoreBackupError('Vault is not ready. Wait for cloud data to finish loading.');
  return;
 }

 setRestoreBackupBusy(true);
 setRestoreBackupError('');

 const insertedActivityIds:string[]=[];
 const insertedQuestionIds:string[]=[];
 const insertedAttemptIds:string[]=[];
 let localSnapshots=new Map<string,string|null>();
 let localWritesStarted=false;

 try{
  const {data:{user},error:userError}=await supabase.auth.getUser();
  if(userError||!user||user.id!==accessState.userId){
   throw new Error('Your session could not be verified. Please sign in again.');
  }

  const backup=restoreBackupData as Record<string,unknown>;
  const data=backup.data as Record<string,unknown>;
  const activities=data.personalActivities as LocalActivity[];
  const questions=data.personalQuestions as LocalMCQ[];
  const attempts=data.personalAttempts as LocalMCQAttempt[];
  const events=data.calendarEvents as VaultEvent[];
  const catalogue=data.clinicalCatalogue as ClinicalCourse[];
  const reminderSettings=data.reminderSettings as {enabled:boolean;defaultReminder:number};
  const preferences=data.preferences as {primaryStage?:LearningStage;theme?:'system'|'light'|'dark'};

  const {data:existingActivities,error:activityCheckError}=activities.length
   ?await supabase.from('vault_group_activities').select('id,group_id,owner_id').in('id',activities.map(item=>item.id))
   :{data:[],error:null};

  if(activityCheckError)throw activityCheckError;

  const existingActivityRows=existingActivities??[];
  const existingActivityIds=new Set(existingActivityRows.map(item=>item.id));
  const activitiesToInsert=activities.filter(item=>!existingActivityIds.has(item.id));

  const activityPayloads=activitiesToInsert.map(item=>({
   id:item.id,
   owner_id:user.id,
   group_id:null,
   learning_stage:item.learningStage??stage,
   title:item.title,
   description:item.description,
   format:item.format,
   course:item.course,
   scheduled_at:item.scheduledAt,
   created_at:item.createdAt,
   duration:item.duration,
   access:'group_only',
   status:item.status,
   assessment_published:Boolean(item.assessmentPublished),
   share_code:null,
   question_count:item.questionCount,
   attempts:item.attempts==='unlimited'?null:item.attempts,
   unlimited_attempts:item.attempts==='unlimited',
   shuffle:item.shuffle,
   feedback:item.feedback
  }));

  if(activityPayloads.length){
   const {error}=await supabase.from('vault_group_activities').insert(activityPayloads as any);
   if(error)throw error;
   insertedActivityIds.push(...activityPayloads.map(item=>item.id));
  }

  const eligibleActivityIds=new Set([
   ...existingActivityRows.filter(item=>item.group_id===null&&item.owner_id===user.id).map(item=>item.id),
   ...insertedActivityIds
  ]);

  const eligibleQuestions=questions.filter(item=>eligibleActivityIds.has(item.activityId));
  const questionIds=eligibleQuestions.map(item=>item.id);

  const {data:existingQuestions,error:questionCheckError}=questionIds.length
   ?await supabase.from('vault_mcq_questions').select('id').in('id',questionIds)
   :{data:[],error:null};

  if(questionCheckError)throw questionCheckError;

  const existingQuestionIds=new Set((existingQuestions??[]).map(item=>item.id));
  const questionsToInsert=eligibleQuestions.filter(item=>!existingQuestionIds.has(item.id)&&!item.imageData);

  const questionPayloads=questionsToInsert.map(item=>({
   id:item.id,
   activity_id:item.activityId,
   created_by:item.createdBy??user.id,
   prompt:item.prompt,
   options:item.options,
   correct_index:item.correctIndex,
   correct_indices:item.correctIndices??[],
   kind:item.kind??'single',
   station_title:item.stationTitle??null,
   station_instructions:item.stationInstructions??null,
   station_duration:item.stationDuration??null,
   checklist_items:item.checklistItems??[],
   image_path:item.imagePath??null,
   matching_pairs:item.matchingPairs??[],
   correct_text:item.correctText??null,
   explanation:item.explanation,
   points:item.points,
   topic:item.topic??null,
   difficulty:item.difficulty??'Moderate',
   created_at:item.createdAt
  }));

  if(questionPayloads.length){
   const {error}=await supabase.from('vault_mcq_questions').insert(questionPayloads as any);
   if(error)throw error;
   insertedQuestionIds.push(...questionPayloads.map(item=>item.id));
  }

  const eligibleAttempts=attempts.filter(item=>eligibleActivityIds.has(item.activityId));
  const attemptIds=eligibleAttempts.map(item=>item.id);

  const {data:existingAttempts,error:attemptCheckError}=attemptIds.length
   ?await supabase.from('vault_mcq_attempts').select('id').eq('user_id',user.id).in('id',attemptIds)
   :{data:[],error:null};

  if(attemptCheckError)throw attemptCheckError;

  const existingAttemptIds=new Set((existingAttempts??[]).map(item=>item.id));
  const attemptsToInsert=eligibleAttempts.filter(item=>!existingAttemptIds.has(item.id));

  const attemptPayloads=attemptsToInsert.map(item=>({
   id:item.id,
   activity_id:item.activityId,
   user_id:user.id,
   started_at:item.startedAt??null,
   submitted_at:item.submittedAt,
   elapsed_seconds:item.elapsedSeconds??null,
   duration_seconds:item.durationSeconds??null,
   question_order:item.questionOrder??null,
   answers:item.answers,
   score:item.score,
   total:item.total
  }));

  if(attemptPayloads.length){
   const {error}=await supabase.from('vault_mcq_attempts').insert(attemptPayloads as any);
   if(error)throw error;
   insertedAttemptIds.push(...attemptPayloads.map(item=>item.id));
  }

  const mergedEvents=[...calendarEvents,...events.filter(item=>!calendarEvents.some(old=>old.id===item.id))];
  const mergedCatalogue=[...clinicalCourses,...catalogue.filter(item=>!clinicalCourses.some(old=>old.id===item.id))];
  const mergedActivities=[...groupActivities,...activities.filter(item=>!groupActivities.some(old=>old.id===item.id))];
  const mergedQuestions=[...mcqQuestions,...eligibleQuestions.filter(item=>!mcqQuestions.some(old=>old.id===item.id))];
  const mergedAttempts=[...mcqAttempts,...eligibleAttempts.filter(item=>!mcqAttempts.some(old=>old.id===item.id))];

  const nextStage=preferences.primaryStage??stage;
  const nextTheme=preferences.theme??themePreference;

  const localValues:[string,unknown][]=[
   ['vault-calendar-events',mergedEvents],
   ['vault-calendar-reminder-settings',reminderSettings],
   ['vault-clinical-catalogue',mergedCatalogue],
   ['vault-group-activities',mergedActivities],
   ['vault-mcq-questions',mergedQuestions],
   ['vault-mcq-attempts',mergedAttempts],
   ['vault-primary-stage',nextStage],
   ['vault-theme',nextTheme]
  ];

  for(const [key] of localValues)localSnapshots.set(key,window.localStorage.getItem(key));

  localWritesStarted=true;
  for(const [key,value] of localValues){
   if(!safeSetItem(key,value)){
    throw new Error(`Could not save "${key}" locally. The restore was rolled back.`);
   }
  }

  setCalendarEvents(mergedEvents);
  setClinicalCourses(mergedCatalogue);
  setGroupActivities(mergedActivities);
  setMcqQuestions(mergedQuestions);
  setMcqAttempts(mergedAttempts);
  setRemindersEnabled(reminderSettings.enabled);
  setDefaultReminder(reminderSettings.defaultReminder);
  setStage(nextStage);
  setBrowseStage(nextStage);
  setPendingStage(nextStage);
  setThemePreference(nextTheme);

  const resolvedTheme=nextTheme==='system'
   ?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light')
   :nextTheme;

  setTheme(resolvedTheme);
  setIconTheme(resolvedTheme);
  document.documentElement.dataset.theme=resolvedTheme;
  document.documentElement.style.colorScheme=resolvedTheme;

  setShowRestoreBackup(false);
  setRestoreBackupData(null);
  setRestoreBackupPreview(null);
  setRestoreBackupName('');
  setNotice(`Backup restored. Added ${insertedActivityIds.length} activities, ${insertedQuestionIds.length} cloud questions and ${insertedAttemptIds.length} attempts. Existing records were kept.`);
 }catch(error){
  console.error('[Vault Backup] Restore failed:',error);

  if(localWritesStarted){
   for(const [key,raw] of localSnapshots){
    try{
     if(raw===null)window.localStorage.removeItem(key);
     else window.localStorage.setItem(key,raw);
    }catch(rollbackError){
     console.error(`[Vault Backup] Local rollback failed for ${key}:`,rollbackError);
    }
   }
  }

  if(insertedAttemptIds.length){
   const {error}=await supabase.from('vault_mcq_attempts').delete().eq('user_id',accessState.userId).in('id',insertedAttemptIds);
   if(error)console.error('[Vault Backup] Attempt rollback failed:',error);
  }
  if(insertedQuestionIds.length){
   const {error}=await supabase.from('vault_mcq_questions').delete().eq('created_by',accessState.userId).in('id',insertedQuestionIds);
   if(error)console.error('[Vault Backup] Question rollback failed:',error);
  }
  if(insertedActivityIds.length){
   const {error}=await supabase.from('vault_group_activities').delete().eq('owner_id',accessState.userId).in('id',insertedActivityIds);
   if(error)console.error('[Vault Backup] Activity rollback failed:',error);
  }

  setRestoreBackupError(error instanceof Error?error.message:'The backup could not be restored. Check the console for details.');
 }finally{
  setRestoreBackupBusy(false);
 }
}; const saveCalendarEvents=(next:VaultEvent[])=>{
  if(safeSetItem('vault-calendar-events',next)) setCalendarEvents(next);
};
 const saveReminderPreferences=(enabled:boolean,minutes:number)=>{
  if(safeSetItem('vault-calendar-reminder-settings',{enabled,defaultReminder:minutes})){
    setRemindersEnabled(enabled);
    setDefaultReminder(minutes);
  }
};
 const requestNotificationPermission=async()=>{if(!('Notification' in window)){setNotificationPermission('unsupported');return;}const permission=await Notification.requestPermission();setNotificationPermission(permission);};
 const openNewEvent=(date=selectedDate)=>{setEditingEventId(null);setEventTitle('');setEventDate(date);setEventStart('09:00');setEventEnd('10:00');setEventCategory('Study');setEventLocation('');setEventNotes('');setEventRecurrence('none');setEventReminderMinutes(defaultReminder?[defaultReminder]:[]);setShowEventEditor(true);};
 const openEditEvent=(event:VaultEvent)=>{setEditingEventId(event.id);setEventTitle(event.title);setEventDate(event.date);setEventStart(event.start);setEventEnd(event.end);setEventCategory(event.category);setEventLocation(event.location);setEventNotes(event.notes);setEventRecurrence(event.recurrence);setEventReminderMinutes((()=>{const raw=event.reminderMinutes??[defaultReminder];return (Array.isArray(raw)?raw:[raw]).filter((n)=>n>0);})());setShowEventEditor(true);};
 const commitEvent=()=>{const title=eventTitle.trim();if(!title){setNotice('Add an event title before saving.');return;}if(eventEnd<=eventStart){setNotice('The end time must be later than the start time.');return;}const nextEvent:VaultEvent={id:editingEventId||`event-${Date.now()}`,title,date:eventDate,start:eventStart,end:eventEnd,category:eventCategory,location:eventLocation.trim(),notes:eventNotes.trim(),recurrence:eventRecurrence,reminderMinutes:eventReminderMinutes};const next=editingEventId?calendarEvents.map(e=>e.id===editingEventId?nextEvent:e):[...calendarEvents,nextEvent];saveCalendarEvents(next);setSelectedDate(eventDate);setCalendarMonth(new Date(`${eventDate}T12:00:00`));setShowEventEditor(false);setNotice(editingEventId?'Event updated on this device.':'Event added to your calendar on this device.');};
 const removeEvent=(id:string)=>{saveCalendarEvents(calendarEvents.filter(e=>e.id!==id));setShowEventEditor(false);setNotice('Event deleted from this device.');};
 const monthStart=new Date(calendarMonth.getFullYear(),calendarMonth.getMonth(),1);
 const gridStart=new Date(monthStart);gridStart.setDate(monthStart.getDate()-((monthStart.getDay()+6)%7));
 const calendarDays=Array.from({length:42},(_,i)=>{const d=new Date(gridStart);d.setDate(gridStart.getDate()+i);return d;});
 const selectedDateObj=new Date(`${selectedDate}T12:00:00`); const weekStart=new Date(selectedDateObj);weekStart.setDate(selectedDateObj.getDate()-((selectedDateObj.getDay()+6)%7)); const weekDays=Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setDate(weekStart.getDate()+i);return d;}); const dayViewDays=[selectedDateObj]; const visibleAgendaDays=calendarView==='Week'?weekDays:calendarView==='Day'?dayViewDays:calendarDays.filter(d=>d.getMonth()===calendarMonth.getMonth());
 const calendarHeading=calendarView==='Day'?selectedDateObj.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'}):calendarView==='Week'?`${weekStart.toLocaleDateString(undefined,{day:'numeric',month:'short'})} Ã¢â‚¬â€œ ${new Date(weekStart.getFullYear(),weekStart.getMonth(),weekStart.getDate()+6).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}`:monthLabel(calendarMonth);
 const eventOccurs=(event:VaultEvent,dateKey:string)=>event.date===dateKey||(event.recurrence==='weekly'&&dateKey>=event.date&&new Date(`${dateKey}T12:00:00`).getDay()===new Date(`${event.date}T12:00:00`).getDay());
 const eventsForDate=(dateKey:string)=>calendarEvents.filter(e=>eventOccurs(e,dateKey)).sort((a,b)=>a.start.localeCompare(b.start));
 const selectedDateLabel=new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});

 if(transitionLabel) return <main className="stage-transition" role="status" aria-live="polite"><div className="transition-brand"><span className="brand-mark"><Layers3 size={21}/></span><b>vault<span className="brand-period">.</span></b></div><div className="transition-content"><span className="transition-spinner"/><h1>{transitionLabel}</h1><p>Getting your learning space ready.</p></div><div className="onboarding-footer">Powered by M.E.E</div></main>;
 if(!isReady || accessState.loading) return <main className="stage-onboarding"><div className="onboarding-brand"><span className="brand-mark"><Layers3 size={21}/></span><b>vault<span className="brand-period">.</span></b></div><p className="onboarding-loading">Checking your accountÃ¢â‚¬Â¦</p><AccountAccessPanel stage={stage} onProfileNameChange={setAccountProfileName} onAccessStateChange={setAccessState}/></main>;
 if(!accessState.signedIn) return <main className="stage-onboarding"><div className="onboarding-brand"><span className="brand-mark"><Layers3 size={21}/></span><b>vault<span className="brand-period">.</span></b></div><section className="onboarding-panel"><div className="eyebrow">YOUR PERSONAL LEARNING SPACE</div><h1>Welcome to Vault</h1><p className="onboarding-lead">Sign in or create an account to continue. Your personal Vault workspace is only available to signed-in users.</p><AccountAccessPanel stage={stage} onProfileNameChange={setAccountProfileName} onAccessStateChange={setAccessState}/></section><div className="onboarding-footer">Powered by M.E.E</div></main>;
 if(!accessState.onboardingCompleted && driveStatus!=='connected') return <main className="stage-onboarding">
  <div className="onboarding-brand"><span className="brand-mark"><Layers3 size={21}/></span><b>vault<span className="brand-period">.</span></b></div>
  <section className="onboarding-panel">
   <div className="eyebrow">SET UP YOUR LEARNING SPACE</div>
   <h1>Connect Google Drive</h1>
   <p className="onboarding-lead">Vault uses your Google Drive to store your learning resources securely. Connect it to continue setting up your learning space.</p>
   {driveStatus==='checking'&&<p className="onboarding-lead">Checking your Google Drive connection…</p>}
   {driveStatus==='error'&&<p className="onboarding-lead">We couldn't verify your connection. Please try again.</p>}
   {driveStatus==='not_connected'&&<p className="onboarding-lead">Your Google Drive is not connected yet.</p>}
   {driveEmail&&<p className="onboarding-footnote">Connected account: {driveEmail}</p>}
   {driveStatus==='error'
    ? <button className="primary-button" onClick={()=>window.location.reload()}>Retry connection check</button>
    : <button className="primary-button" disabled={driveBusy||driveStatus==='checking'} onClick={()=>{setDriveBusy(true);window.location.assign('/api/google-drive/connect');}}>
       {driveBusy?'Opening Google…':driveStatus==='checking'?'Checking connection…':'Connect Google Drive'}
      </button>}
   <p className="onboarding-footnote"><ShieldCheck size={14}/> Your Drive files are not made public. You can disconnect Google Drive later.</p>
  </section>
  <div className="onboarding-footer">Powered by M.E.E</div>
 </main>;
 if(showStagePicker || !accessState.onboardingCompleted) return <main className="stage-onboarding"><div className="onboarding-brand"><span className="brand-mark"><Layers3 size={21}/></span><b>vault<span className="brand-period">.</span></b></div><section className="onboarding-panel"><div className="eyebrow">YOUR MEDICAL-SCHOOL JOURNEY</div><h1>{isFirstVisit ? 'Welcome to Vault' : 'Change your primary stage'}</h1><p className="onboarding-lead">{isFirstVisit?'Choose the stage that best describes where you are now. Vault will organise your home page and learning shortcuts around it.':'Changing your primary stage changes your default learning space. Your saved resources and learning history remain intact.'}</p><div className="stage-choice-list">{learningStages.map((item,index)=><button key={item.name} className={'stage-choice '+((isFirstVisit?stage:pendingStage)===item.name?'stage-choice-active':'')} onClick={()=>isFirstVisit?chooseStage(item.name):setPendingStage(item.name)}><span className="stage-choice-number">0{index+1}</span><span className="stage-choice-copy"><b>{item.name}</b><small>{item.detail}</small></span>{!isFirstVisit&&pendingStage===item.name?<CheckCircle2 size={18}/>:<ArrowRight size={18}/>}</button>)}</div>{!isFirstVisit&&<div className="stage-confirm-actions"><button className="outline-button" onClick={()=>setShowStagePicker(false)}>Cancel</button><button className="primary-button" onClick={requestStageChange} disabled={pendingStage===stage}>Continue</button></div>}<p className="onboarding-footnote"><ShieldCheck size={14}/> Your primary stage is changed only here in Profile settings. Exploring another stage in Learn does not change your primary stage.</p></section><div className="onboarding-footer">Powered by M.E.E</div></main>;
 return <main className="app-shell">
  <style jsx global>{`
   .calendar-page-intro{display:flex;align-items:flex-end;justify-content:space-between;gap:20px}.calendar-workspace{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(280px,.85fr);gap:20px;align-items:start}.calendar-main-panel,.selected-day-panel,.calendar-connection-panel{padding:22px}.calendar-toolbar{display:flex;justify-content:space-between;align-items:center;gap:14px;margin-bottom:22px}.calendar-toolbar h2{font-size:24px;margin:5px 0 0}.calendar-toolbar-actions{display:flex;align-items:center;gap:7px}.calendar-icon-button,.calendar-today-button{height:36px;min-width:36px;border:1px solid var(--line,#e8e5e1);border-radius:10px;background:white;color:var(--ink,#292724);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;font-size:20px}.calendar-today-button{font-size:12px;padding:0 12px}.calendar-view-select-wrap{position:relative;display:inline-flex;align-items:center;margin-left:5px;height:38px;min-width:112px;border:1px solid var(--line,#e8e5e1);border-radius:11px;background:#fff;color:var(--ink,#292724)}.calendar-view-select{appearance:none;-webkit-appearance:none;width:100%;height:100%;border:0;outline:none;background:transparent;color:inherit;font:inherit;font-size:13px;padding:0 32px 0 13px;cursor:pointer}.calendar-view-select-wrap>svg{position:absolute;right:11px;pointer-events:none;color:#777}.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.calendar-weekdays,.calendar-month-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr))}.calendar-weekdays span{text-align:center;font-size:11px;color:#89847e;padding:0 0 12px;font-weight:600}.calendar-day{min-height:91px;border:0;border-top:1px solid #efede9;border-right:1px solid #efede9;background:white;text-align:left;padding:9px 7px;position:relative;cursor:pointer;color:#35322e;display:flex;flex-direction:column;align-items:flex-start;gap:6px}.calendar-day:nth-child(7n){border-right:0}.calendar-day:hover{background:#faf9f7}.calendar-day.outside-month{background:#fbfaf9;color:#b9b4ad}.calendar-day.is-selected{background:#f1effb;box-shadow:inset 0 0 0 1px #bcb4e9}.calendar-day.is-today .calendar-day-number{background:#302a55;color:white;border-radius:50%;width:25px;height:25px;display:grid;place-items:center}.calendar-day-number{font-size:12px;font-weight:600}.calendar-day-dots{display:flex;gap:4px;min-height:7px}.event-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#9a8ed0;flex:none}.dot-lecture,.accent-lecture{background:#83a9ce}.dot-practical,.accent-practical{background:#72a994}.dot-exam,.accent-exam{background:#d77f79}.dot-clinical,.accent-clinical{background:#c69a65}.dot-personal,.accent-personal{background:#a5a0a0}.dot-group,.accent-group{background:#8d9bc9}.calendar-day-count{font-size:10px;color:#827b73;white-space:nowrap}.calendar-side-column{display:flex;flex-direction:column;gap:16px}.selected-day-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.selected-day-heading h3{font-size:16px;line-height:1.35;margin:7px 0 0}.selected-day-events{margin-top:18px}.calendar-empty-day{display:flex;flex-direction:column;align-items:flex-start;gap:9px;padding:12px 2px 4px}.calendar-empty-day b{font-size:13px}.calendar-empty-day span{font-size:12px;color:#89847e;line-height:1.5}.calendar-empty-day .text-link{margin-top:4px}.calendar-event-card{display:flex;gap:11px;border-top:1px solid #efede9;padding:14px 0;position:relative}.event-accent{width:3px;border-radius:4px;background:#9a8ed0;flex:none}.calendar-event-copy{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1}.event-category{font-size:10px;text-transform:uppercase;letter-spacing:.07em;color:#8a837c}.calendar-event-copy b{font-size:13px;overflow-wrap:anywhere}.calendar-event-copy small{font-size:11px;color:#817b74;display:flex;align-items:center;gap:5px}.calendar-event-copy p{font-size:11px;color:#817b74;line-height:1.5;margin:2px 0 0}.event-edit-button{border:0;background:transparent;color:#665b9a;font-size:11px;cursor:pointer;align-self:flex-start}.calendar-connection-panel{display:flex;gap:13px}.connection-icon{width:36px;height:36px;border-radius:11px;background:#f0eef9;color:#645b9b;display:grid;place-items:center;flex:none}.calendar-connection-panel h3{font-size:14px;margin:5px 0}.calendar-connection-panel p{font-size:11px;line-height:1.55;color:#817b74;margin:0 0 10px}.connection-status{font-size:10px;color:#77716a}.calendar-local-note{display:flex;gap:8px;align-items:flex-start;padding:0 4px;color:#8a837c;font-size:10px;line-height:1.5}.calendar-local-note svg{flex:none}.agenda-list{display:flex;flex-direction:column}.agenda-day{display:grid;grid-template-columns:55px 1fr;gap:15px;padding:13px 0;border-top:1px solid #efede9}.agenda-date{display:flex;flex-direction:column;align-items:center;gap:4px;color:#827b73;font-size:11px}.agenda-date span{font-size:20px;color:#35322e;font-weight:600}.agenda-items{display:flex;flex-direction:column;gap:7px}.agenda-event{border:0;background:#faf9f7;border-radius:9px;padding:9px 11px;display:flex;align-items:center;gap:9px;text-align:left;cursor:pointer}.agenda-event span:nth-child(2){display:flex;flex-direction:column;gap:4px}.agenda-event b{font-size:12px}.agenda-event small,.agenda-none{font-size:10px;color:#89847e}.event-editor-backdrop{position:fixed;inset:0;background:#211e2c66;z-index:1000;display:grid;place-items:center;padding:18px}.event-editor-dialog{width:min(560px,100%);max-height:90vh;overflow:auto;background:white;border-radius:18px;padding:24px;box-shadow:0 20px 70px #0002}.event-editor-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}.event-editor-heading h2{font-size:22px;margin:5px 0 0}.event-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}.event-form-field{display:flex;flex-direction:column;gap:12px;font-size:12px;font-weight:600;color:#514c46}.event-form-field.full{grid-column:1/-1}.event-form-field input,.event-form-field select,.event-form-field textarea{width:100%;border:1px solid #e6e2dc;border-radius:9px;padding:10px 11px;font:inherit;font-weight:400;color:#302d29;background:white;outline:none}.event-form-field input:focus,.event-form-field select:focus,.event-form-field textarea:focus{border-color:#9589c8;box-shadow:0 0 0 3px #9589c822}.optional-label{font-size:10px;color:#9b958e;font-weight:400}.event-editor-actions{display:flex;align-items:center;gap:9px;margin-top:22px}.event-editor-actions>span{flex:1}.delete-event-button{border:0;background:transparent;color:#b64d49;font-size:12px;cursor:pointer;margin-right:auto}.event-editor-actions .primary-button,.event-editor-actions .outline-button{white-space:nowrap}.calendar-page-intro .primary-button{flex:none}@media(max-width:900px){.calendar-workspace{grid-template-columns:1fr}.calendar-side-column{display:grid;grid-template-columns:1fr 1fr}.calendar-local-note{grid-column:1/-1}}@media(max-width:620px){.calendar-page-intro{align-items:flex-start;flex-direction:column}.calendar-toolbar{align-items:flex-start;flex-direction:column}.calendar-toolbar-actions{width:100%;flex-wrap:wrap}.calendar-day{min-height:67px;padding:7px 4px}.calendar-day-count{font-size:9px}.calendar-weekdays span{font-size:10px}.calendar-side-column{display:flex}.calendar-main-panel,.selected-day-panel,.calendar-connection-panel{padding:15px}.event-editor-dialog{padding:18px}.event-form-grid{gap:11px}.event-editor-actions{flex-wrap:wrap}.event-editor-actions>span{display:none}.event-editor-actions .primary-button{margin-left:auto}}
.calendar-preferences-content{display:flex;flex-direction:column;gap:18px;margin:18px 0}.reminder-options-field{border:0;padding:0;margin:0;min-width:0}.reminder-options-field legend{font-size:13px;font-weight:650;margin-bottom:10px}.reminder-options-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px 14px;padding:12px;border:1px solid #eeeae5;border-radius:12px}.reminder-option{display:flex;align-items:center;gap:8px;font-size:12px;color:#45413d}.reminder-option input{accent-color:#6557a5}.reminder-help-text{display:block;color:#817a72;font-size:11px;margin-top:8px}@media(max-width:520px){.reminder-options-grid{grid-template-columns:1fr}}.notification-preference-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px;border:1px solid #eeeae5;border-radius:12px}.notification-preference-row b{font-size:13px}.notification-preference-row p,.calendar-reminder-note{font-size:11px;line-height:1.55;color:#817b74;margin:6px 0}.notification-preference-row small{font-size:10px;color:#918a82}.notification-toggle{display:flex;align-items:center;gap:9px;font-size:12px;color:#49443e}.notification-toggle input{accent-color:#7466b4;width:16px;height:16px}.calendar-reminder-note{padding:11px 12px;background:#f8f7f4;border-radius:9px;margin:0}.calendar-view-switch{flex-wrap:wrap}@media(max-width:720px){.calendar-toolbar{align-items:flex-start;flex-direction:column}.calendar-toolbar-actions{width:100%;flex-wrap:wrap}.calendar-view-switch{order:5;width:100%;justify-content:space-between;margin:5px 0 0}.notification-preference-row{align-items:flex-start;flex-direction:column}}
   .mobile-nav-icon-wrap{position:relative;display:inline-flex;align-items:center;justify-content:center}.mobile-nav-icon-wrap .nav-count{position:absolute;top:-7px;right:-10px;min-width:15px;height:15px;padding:0 4px;border-radius:99px;font-size:9px;line-height:15px;text-align:center;z-index:2}
  `}
</style>
  <aside className="sidebar"><div className="brand"><div className="brand-mark"><Layers3 size={21}/></div><span>vault<span className="brand-period">.</span></span></div><div className="side-label">WORKSPACE</div><nav className="side-nav">{nav.map(({name,icon:Icon})=><button key={name} onClick={()=>go(name)} className={section===name?'nav-item active':'nav-item'}><Icon size={18}/><span>{name}</span>{name==='Groups'&&pendingGroupRequestCount>0&&<i className="nav-count">{pendingGroupRequestCount}</i>}</button>)}</nav><div className="side-bottom"><div className="side-card"><div className="side-card-icon"><Sparkles size={16}/></div><strong>Your space, your pace.</strong><p>Build steady learning habits, one session at a time.</p></div><button className="profile-mini" onClick={()=>go('Profile')}><div className="avatar">{(accountProfileName || 'Chief').charAt(0).toUpperCase()}</div><span><b>{accountProfileName || 'Chief'}</b><small>Medical student</small></span><MoreHorizontal size={18}/></button></div></aside>
  <section className="main-area"><header className="topbar"><button className="mobile-brand" onClick={()=>go('Home')}><span className="brand-mark"><Layers3 size={18}/></span><b>vault<span className="brand-period">.</span></b></button><div className="crumb"><span>Workspace</span><span className="crumb-slash">/</span><b>{section}</b></div><div className="top-actions"><label className="searchbox"><Search size={16}/><input value={query} onChange={e=>{setQuery(e.target.value);if(e.target.value)setSection('Learn')}} placeholder="Search your Vault"/><kbd>Ã¢Å’Ëœ K</kbd></label><div className="notification-bell-wrap" style={{position:'relative'}}>
<button className="icon-button" aria-label={`Notifications${notifications.filter(item=>!item.read_at).length?`, ${notifications.filter(item=>!item.read_at).length} unread`:''}`} title="Notifications" onClick={()=>setShowNotifications(current=>!current)}>
<Bell size={19}/>
{notifications.some(item=>!item.read_at)&&<i style={{position:'absolute',top:'5px',right:'5px',width:'8px',height:'8px',borderRadius:'50%',background:'#e05252',border:'2px solid var(--surface)'}}/>}
</button>
{showNotifications&&<div className="notification-dropdown" style={{position:'absolute',zIndex:100,right:0,top:'calc(100% + 12px)',width:'min(360px, calc(100vw - 32px))',maxHeight:'min(70vh,520px)',overflowY:'auto',background:'#fff',border:'1px solid var(--line)',borderRadius:'14px',boxShadow:'0 12px 36px rgba(0,0,0,.16)',padding:'12px'}}>
<div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'4px 4px 10px'}}>
<strong>Notifications</strong>
<span style={{fontSize:'12px',color:'var(--muted)'}}>{notifications.filter(item=>!item.read_at).length} unread</span>
</div>
{notifications.length===0?<p style={{padding:'18px 8px',textAlign:'center',fontSize:'13px',color:'var(--muted)'}}>YouÃ¢â‚¬â„¢re all caught up.</p>:notifications.map(notification=><button key={notification.id} onClick={async()=>{
setShowNotifications(false);
if(!notification.read_at&&accessState.userId){
const readAt=new Date().toISOString();
const {error}=await supabase.from('vault_notifications').update({read_at:readAt}).eq('id',notification.id).eq('recipient_id',accessState.userId);
if(!error)setNotifications(current=>current.map(item=>item.id===notification.id?{...item,read_at:readAt}:item));
}
setGroupCompletionFilter('all');
setHighlightedActivityId(notification.activity_id);
setActiveGroupId(notification.group_id);
go('Groups');
}} style={{display:'block',width:'100%',textAlign:'left',padding:'12px 10px',border:0,borderTop:'1px solid var(--line)',background:notification.read_at?'transparent':'var(--surface-raised, rgba(127,127,127,.09))',color:'var(--ink)',cursor:'pointer',borderRadius:'6px'}}>
<span style={{display:'flex',alignItems:'center',gap:'7px',fontSize:'12px',fontWeight:700}}>
{notification.event_type==='new_group_assessment'?<FileText size={14}/>:<Activity size={14}/>}
{notification.event_type==='new_group_assessment'?'New group assessment':'New group activity'}
{!notification.read_at&&<i style={{marginLeft:'auto',width:'7px',height:'7px',borderRadius:'50%',background:'#e05252'}}/>}
</span>
<span style={{display:'block',fontSize:'13px',lineHeight:1.45,marginTop:'5px'}}>{notification.body}</span>
<span style={{display:'block',fontSize:'11px',color:'var(--muted)',marginTop:'5px'}}>{new Date(notification.created_at).toLocaleString()}</span>
</button>)}
</div>}
</div><button className="icon-button theme-toggle" aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'} title={theme==='dark'?'Switch to light mode':'Switch to dark mode'} aria-pressed={theme==='dark'} onClick={toggleTheme}><span key={iconTheme}
className={`theme-celestial ${iconTheme==='dark'?'is-dark':'is-light'}`}
aria-hidden="true">

<svg className="celestial-symbol" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <defs>
    <mask id="celestial-moon-mask">
      <rect width="24" height="24" fill="black" />
      <circle cx="12" cy="12" r="8" fill="white" />
      <circle
        className="moon-shadow"
        cx="20"
        cy="12"
        r="7.5"
        fill="black"
      />
    </mask>
  </defs>

  <g className="sun-rays" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
    <path d="M12 2v2"/>
    <path d="M12 20v2"/>
    <path d="M4.93 4.93l1.42 1.42"/>
    <path d="M17.65 17.65l1.42 1.42"/>
    <path d="M2 12h2"/>
    <path d="M20 12h2"/>
    <path d="M4.93 19.07l1.42-1.42"/>
    <path d="M17.65 6.35l1.42-1.42"/>
  </g>

  <circle
    className="celestial-disc"
    cx="12"
    cy="12"
    r="8"
    stroke="currentColor"
    strokeWidth="2"
    fill="currentColor"
    mask="url(#celestial-moon-mask)"
  />
</svg>
</span></button><button className="icon-button" aria-label="Settings" onClick={()=>go('Profile')}><Settings2 size={18}/></button><div className="avatar top-avatar">{(accountProfileName || 'Chief').charAt(0).toUpperCase()}</div></div></header>
  <div className="content">
   {Object.keys(quarantinedKeys).length > 0 && (
    <aside className="assessment-validation-alert" role="alert" style={{margin:'0 0 20px',padding:'14px 16px',borderRadius:'10px'}}>
     <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'8px'}}>
      <ShieldCheck size={18}/><strong>Storage Protection Active</strong>
      <span>Vault preserved unreadable data. Automatic saving is paused to prevent data loss.</span>
     </div>
     <div style={{display:'grid',gap:'8px'}}>
      {Object.entries(quarantinedKeys).map(([key, item]) => (
       <div key={key} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'8px 12px',background:'rgba(255,255,255,0.7)',borderRadius:'6px',fontSize:'12px',flexWrap:'wrap',gap:'8px'}}>
        <div><code>{key}</code> Ã‚Â· <small style={{color:'var(--muted)'}}>{item.reason}</small></div>
        <div style={{display:'flex',gap:'6px'}}>
         <button className="mini-action" onClick={()=>copyQuarantinedData(key)}>Copy raw</button>
         <button className="mini-action" onClick={()=>restoreRepairedData(key)}>Restore</button>
         <button className="mini-action danger" onClick={()=>resetQuarantinedKey(key)}>Reset</button>
        </div>
       </div>
      ))}
     </div>
    </aside>
   )}
   {section==='Home'&&<>
    <div className="welcome-row"><div><div className="eyebrow">{todayLabel}</div><h1>{greet}, {accountProfileName || 'Chief'} <span className="wave">Ã¢Å“Â³</span></h1><p className="subheading">A little progress, consistently made, goes a long way.</p></div><div className="welcome-actions"><button className="outline-button" onClick={()=>go('Schedule')}><CalendarDays size={16}/> View schedule</button></div></div>
    <div className="hero-card"><div className="hero-copy"><div className="hero-kicker"><span className="live-dot"/> YOUR LEARNING SPACE</div><h2>Make room for<br/><em>what matters.</em></h2><p>Your resources, study groups and academic progress Ã¢â‚¬â€ together in one place.</p><button className="hero-button" onClick={()=>go('Learn')}>Explore learning <ArrowRight size={16}/></button></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-book"><BookOpen size={56} strokeWidth={1.25}/></div><div className="art-chip chip-one"><CheckCircle2 size={15}/> Keep going</div><div className="art-chip chip-two"><AudioLines size={16}/> Learn your way</div><div className="art-spark">Ã¢Å“Â³</div></div></div>
    <div className="section-heading"><div><div className="eyebrow">PICK UP WHERE YOU LEFT OFF</div><h2>My learning</h2></div><button className="text-link" onClick={()=>go('Learn')}>All courses <ArrowRight size={15}/></button></div>
    {stage==='Preclinicals'?<div className="course-grid">{courses.map(c=><button className="course-card" key={c.name} onClick={()=>go('Learn')}><div className="course-top"><span className={'course-icon '+c.color}>{c.icon}</span><span className="more"><MoreHorizontal size={18}/></span></div><div className="course-stage">{c.stage}</div><h3>{c.name}</h3><div className="course-meta"><span>{c.topics}</span><span>{c.progress}%</span></div><div className="progress-track"><span style={{width:c.progress+'%'}}/></div></button>)}</div>:<div className="stage-home-empty"><div className="banner-symbol"><BookOpen size={25}/></div><div><b>Your {stage} space is selected</b><p>Its course catalogue and published resources will appear here as they are added. You can still explore the other stages in Learn.</p></div><button className="small-link" onClick={()=>go('Learn')}>Explore {stage} <ArrowRight size={14}/></button></div>}
    <div className="lower-grid"><section className="panel"><div className="panel-heading"><div><div className="eyebrow">STUDY TOGETHER</div><h2>My groups</h2></div><button className="small-link" onClick={()=>go('Groups')}>See all <ArrowRight size={14}/></button></div><div className="group-list">{vaultGroups.slice(0,3).map(g=><button className="group-row" key={g.id} onClick={()=>{setActiveGroupId(g.id);go('Groups')}}><div className="group-avatar">{groupInitials(g.name)}</div><div className="group-info"><b>{g.name}</b><span>{g.learningStage} Ã‚Â· {g.courses.join(', ')}</span><small>{g.members.length} member Ã‚Â· {groupActivities.filter(a=>a.groupId===g.id).length} activities</small></div><ArrowRight size={16} className="muted-arrow"/></button>)}{vaultGroups.length===0&&<p className="fine-print">Your groups will appear here when you create or join one.</p>}</div></section><section className="panel focus-panel"><div className="panel-heading"><div><div className="eyebrow">A GENTLE REMINDER</div><h2>Your next step</h2></div><span className="focus-icon"><Compass size={18}/></span></div><div className="focus-content"><div className="focus-number">01</div><div><b>Choose one topic to revisit</b><p>Small, focused sessions can make revision feel more manageable.</p></div></div><button className="focus-action" onClick={()=>go('Learn')}>Open my learning <ArrowRight size={15}/></button></section></div>
   </>}
   {section==='Learn'&&<><div className="page-intro"><div className="eyebrow">YOUR ACADEMIC LIBRARY</div><h1>Learn <span className="wave">Ã¢Å“Â³</span></h1><p className="subheading">Explore resources by stage, course and topic.</p></div>{showBrowsePicker&&<div className="browse-stage-panel"><div><b>Choose a stage to explore</b><p>This changes what you are browsing, not your primary stage.</p></div><div className="browse-stage-options">{learningStages.filter(item=>item.name!==browseStage).map(item=><button key={item.name} className={browseCandidate===item.name?'browse-stage-option chosen':'browse-stage-option'} onClick={()=>setBrowseCandidate(item.name)}><span>{item.name}</span><small>{item.description}</small></button>)}</div><div className="browse-stage-footer"><button className="primary-button" onClick={()=>openBrowseStage(browseCandidate)}>Open {browseCandidate}</button></div></div>}{browseStage==='Preclinicals'?<><div className="library-banner"><div><span className="eyebrow">PRECLINICALS</span><h2>Build your foundations.</h2><p>Start with the subjects and resources available in your learning space.</p></div><div className="banner-symbol"><Library size={36}/></div></div><div className="section-heading compact"><div><div className="eyebrow">FOUNDATIONAL COURSES</div><h2>Browse courses</h2></div><span className="muted-count">{filtered.length} of 3 foundations</span></div><div className="course-grid">{filtered.map(c=><button className="course-card" key={c.name} onClick={()=>setNotice(`${c.name} course selected. Topic and resource pages are the next build milestone.`)}><div className="course-top"><span className={'course-icon '+c.color}>{c.icon}</span><span className="more"><ArrowRight size={17}/></span></div><div className="course-stage">{c.stage}</div><h3>{c.name}</h3><div className="course-meta"><span>{c.topics}</span><span>{c.progress}%</span></div><div className="progress-track"><span style={{width:c.progress+'%'}}/></div></button>)}</div><p className="fine-print foundation-note">Preclinicals has three protected foundational parent courses: Anatomy, Biochemistry and Physiology. Curriculum changes are organised as topics, subtopics or modules within these foundations, rather than creating additional parent courses.</p><div className="resource-types"><div className="eyebrow">RESOURCE TYPES</div><div className="resource-row"><span><CircleHelp size={18}/> MCQs</span><span><Layers3 size={18}/> Flashcards</span><small>Available categories</small></div><p className="fine-print">Other formats such as notes, practical materials and audio are part of the planned platform architecture; they are not represented as published resources yet.</p></div></>:browseStage==='Clinicals'?<><div className="section-heading compact clinical-heading"><div><div className="eyebrow">CLINICAL DISCIPLINES</div><h2>Browse disciplines</h2></div><button className="outline-button" onClick={()=>{setShowCatalogueManager(v=>!v);setEditingCourseId(null);setCourseName('');setCourseDetail('');}}><Settings2 size={15}/>{showCatalogueManager?'Close catalogue tools':'Catalogue management'}</button></div>
 <div className="clinical-course-grid">{clinicalCourses.filter(c=>!c.archived).map(c=><article className="clinical-course-card" key={c.id}><div className="clinical-course-icon"><HeartPulse size={17}/></div><div className="clinical-course-copy"><h3>{c.name}</h3><p>{c.detail}</p><small>Course category Ã‚Â· Resources not yet published</small></div></article>)}</div>
 {clinicalCourses.filter(c=>!c.archived).length===0&&<div className="empty-state"><h3>No active Clinicals courses</h3><p>Use catalogue management to add a course.</p></div>}
 {showCatalogueManager&&<section className="catalogue-manager"><div className="catalogue-manager-heading"><div><span className="eyebrow">LOCAL ADMIN PREVIEW</span><h3>Manage Clinicals catalogue</h3><p>Add or revise disciplines as curricula change. This prototype saves changes in this browser only.</p></div><span className="prototype-pill">Not permission-protected</span></div><div className="catalogue-form"><label>Course name<input value={courseName} onChange={e=>setCourseName(e.target.value)} placeholder="e.g. Emergency Medicine"/></label><label>Description<input value={courseDetail} onChange={e=>setCourseDetail(e.target.value)} placeholder="Brief description (optional)"/></label><div className="catalogue-form-actions"><button className="primary-button" onClick={saveClinicalCourse}><Plus size={15}/>{editingCourseId?'Save changes':'Add course'}</button>{editingCourseId&&<button className="outline-button" onClick={()=>{setEditingCourseId(null);setCourseName('');setCourseDetail('');}}>Cancel edit</button>}</div></div><div className="catalogue-admin-list"><div className="catalogue-list-heading"><b>Active courses</b><span>{clinicalCourses.filter(c=>!c.archived).length}</span></div>{clinicalCourses.filter(c=>!c.archived).map(c=><div className="catalogue-admin-row" key={c.id}><div><b>{c.name}</b><small>{c.detail||'No description added'}</small></div><div><button className="mini-action" onClick={()=>editClinicalCourse(c)}>Edit</button><button className="mini-action danger" onClick={()=>archiveClinicalCourse(c.id)}>Archive</button></div></div>)}</div><button className="text-link archived-toggle" onClick={()=>setShowArchivedCourses(v=>!v)}>{showArchivedCourses?'Hide':'Show'} archived courses ({clinicalCourses.filter(c=>c.archived).length}) <ChevronDown size={14}/></button>{showArchivedCourses&&<div className="catalogue-admin-list archived-list">{clinicalCourses.filter(c=>c.archived).length===0?<p className="fine-print">No archived courses.</p>:clinicalCourses.filter(c=>c.archived).map(c=><div className="catalogue-admin-row" key={c.id}><div><b>{c.name}</b><small>{c.detail||'No description added'}</small></div><button className="mini-action" onClick={()=>restoreClinicalCourse(c.id)}>Restore</button></div>)}</div>}<p className="fine-print">Archiving hides a course from the active catalogue; this local demonstration retains its record. A production database must also preserve associated topics, resources, attempts, progress and contribution history.</p></section>}
 </>:<div className="empty-state"><div className="empty-icon"><BookOpen size={24}/></div><h3>Learning catalogue unavailable</h3><p>Choose Preclinicals or Clinicals to browse the available academic structure.</p></div>}<section className="panel personal-assessments-panel"><div className="panel-heading"><div><div className="eyebrow">YOUR PRIVATE WORKSPACE</div><h2>Personal assessments</h2><p className="subheading">Create and practise assessments.</p></div><div className="activity-heading-actions"><label className="activity-completion-control"><span className="sr-only">Filter personal assessments</span><select className="activity-completion-select" value={personalCompletionFilter} onChange={e=>setPersonalCompletionFilter(e.target.value as ActivityCompletionFilter)}><option value="all">All</option><option value="todo">To do</option><option value="done">Done</option></select></label><div className="activity-sort-control"><button type="button" className="activity-sort-button" aria-expanded={showPersonalSortMenu} onClick={()=>setShowPersonalSortMenu(v=>!v)}>Sort <ChevronDown size={13}/></button>{showPersonalSortMenu&&<div className="activity-sort-menu"><button type="button" className={personalActivitySort==='upcoming'?'selected':''} onClick={()=>{setPersonalActivitySort('upcoming');setShowPersonalSortMenu(false)}}>Upcoming first</button><button type="button" className={personalActivitySort==='recently_created'?'selected':''} onClick={()=>{setPersonalActivitySort('recently_created');setShowPersonalSortMenu(false)}}>Recently created</button><button type="button" className={personalActivitySort==='oldest_created'?'selected':''} onClick={()=>{setPersonalActivitySort('oldest_created');setShowPersonalSortMenu(false)}}>Oldest created</button><button type="button" className={personalActivitySort==='latest_scheduled'?'selected':''} onClick={()=>{setPersonalActivitySort('latest_scheduled');setShowPersonalSortMenu(false)}}>Latest scheduled</button></div>}</div><button className="primary-button" onClick={()=>{setActivityDraftId(null);setActivityOwner('personal');setActivityCloseDate('');setActivityCloseTime('');setActivityCourse(stage==='Clinicals'?(clinicalCourses.find(c=>!c.archived)?.name||'Medicine'):'Anatomy');setActivityFormat('MCQ');setActivityAccess('group_only');setActivityDate(localDateKey(new Date()));setActivityTime('18:00');setActivityFormError('');setActivityTitleError('');setActivityTitle('');setActivityDescription('');setActivityEditorStage('details');setShowActivityEditor(true);}}><Plus size={15}/> Create assessment</button></div></div><div className="personal-assessment-summary"><span><b>{groupActivities.filter(a=>a.ownerType==='personal'||a.groupId==='__personal__').length}</b> personal assessments</span><span><b>{mcqQuestions.filter(q=>groupActivities.some(a=>(a.ownerType==='personal'||a.groupId==='__personal__')&&a.id===q.activityId)).length}</b> saved questions</span><span><b>{mcqAttempts.filter(at=>groupActivities.some(a=>(a.ownerType==='personal'||a.groupId==='__personal__')&&a.id===at.activityId)).length}</b> attempts</span></div>{groupActivities.filter(a=>a.ownerType==='personal'||a.groupId==='__personal__').length===0?<div className="personal-empty-state"><div className="empty-icon"><BookOpen size={22}/></div><b>Your personal practice starts here</b><p>Create a private assessment, add questions and track your attempts.</p></div>:filterActivitiesByCompletion(groupActivities.filter(a=>a.ownerType==='personal'||a.groupId==='__personal__'),personalCompletionFilter,mcqQuestions,mcqAttempts).length===0?<p className="fine-print">No assessments in this view. Choose All to see the rest.</p>:<div className="group-activity-list personal-assessment-list">{sortActivities(filterActivitiesByCompletion(groupActivities.filter(a=>a.ownerType==='personal'||a.groupId==='__personal__'),personalCompletionFilter,mcqQuestions,mcqAttempts),personalActivitySort).map(a=><article className="group-activity-card personal-assessment-card" key={a.id}><div><span className="access-pill">Private Ã‚Â· {a.status==='published'?'Published':'Draft'} Ã‚Â· {a.format}</span><h4>{a.title}</h4><p>{a.course||'No course selected'} Ã‚Â· {new Date(a.scheduledAt).toLocaleString()} Ã‚Â· {a.duration} min</p><small>{mcqQuestions.filter(q=>q.activityId===a.id).length} question(s) Ã‚Â· {a.attempts==='unlimited'?'Unlimited':a.attempts} attempt(s)</small><div className="assessment-card-actions"><button className="mini-action" disabled={!supportedAssessmentFormats.includes(a.format)} onClick={()=>openAssessmentBuilder(a)}>{a.assessmentPublished?'View questions':'Add / edit questions'} ({mcqQuestions.filter(q=>q.activityId===a.id).length})</button><button className="mini-action" disabled={a.status!=='published'||!supportedAssessmentFormats.includes(a.format)||mcqQuestions.filter(q=>q.activityId===a.id).length===0} onClick={()=>{setAssessmentActivityId(a.id);setShowAssessmentBuilder(false);startMCQAttempt(a);}}>Start practice</button></div><div className="attempt-history"><div className="attempt-history-heading"><b>Attempt history</b><span>{mcqAttempts.filter(at=>at.activityId===a.id).length} recorded</span></div>{mcqAttempts.filter(at=>at.activityId===a.id).length===0?<small>No attempts yet.</small>:mcqAttempts.filter(at=>at.activityId===a.id).slice().sort((x,y)=>y.submittedAt.localeCompare(x.submittedAt)).map(at=><div className="attempt-history-row" key={at.id}><div><b>{at.score}/{at.total} marks Ã‚Â· {at.total?Math.round(at.score/at.total*100):0}%</b><small>{new Date(at.submittedAt).toLocaleString()} Ã‚Â· {at.elapsedSeconds!==undefined?`${Math.floor(at.elapsedSeconds/60)}m ${at.elapsedSeconds%60}s`:'Duration unavailable'}</small></div><button className="mini-action" onClick={()=>reviewMCQAttempt(at)}>Review</button></div>)}</div></div></article>)}</div>}</section></>}
   {section==='Groups'&&<><div className="page-intro"><div className="eyebrow">LEARN WITH OTHERS</div><h1>My groups <span className="wave">Ã¢Å“Â³</span></h1><p className="subheading">Create focused spaces for shared revision and scheduled practice.</p></div>
    {!activeGroup?<><div className="group-toolbar"><label className="searchbox group-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find one of your groups"/></label><button className="primary-button" onClick={()=>{setGroupStage(stage);setShowGroupEditor(true)}}><Plus size={16}/> Create a group</button></div><div className="panel" style={{padding:20,marginBottom:18}}>
 <div className="panel-heading">
  <div>
   <div className="eyebrow">PRIVATE GROUP</div>
   <h3>Join with an invitation code</h3>
   <p className="subheading">Enter a code shared by a group manager.</p>
  </div>
 </div>
 <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
  <input
   value={inviteCode}
   onChange={e=>setInviteCode(e.target.value)}
   placeholder="Enter invitation code"
   style={{flex:1,minWidth:180}}
  />
  <button
   className="primary-button"
   disabled={membershipLoading}
   onClick={acceptGroupInvite}
  >
   Join group
  </button>
 </div>
</div>

<div className="panel" style={{padding:20,marginBottom:18}}>
 <div className="eyebrow">GROUP DIRECTORY</div>
 <h3>Discover groups</h3>
 <p className="subheading">Find study groups in your learning stage and request to join.</p>

 {discoverableGroups.length===0?
  <p className="fine-print">No discoverable groups are available in your learning stage yet.</p>
  :
  <div className="group-cards">
   {discoverableGroups.map(g=>
    <article className="group-card" key={g.id}>
     <div className="group-card-top">
      <div className="group-avatar large">{groupInitials(g.name)}</div>
      <span className="access-pill">Discoverable</span>
     </div>
     <h3>{g.name}</h3>
     <p>{g.description||`${g.learningStage} Ã‚Â· ${g.courses.join(', ')}`}</p>
     <button
      className="primary-button"
      disabled={membershipLoading}
      onClick={()=>requestGroupMembership(g.id)}
     >
      Request to join
     </button>
    </article>
   )}
  </div>
 }
</div>
    <div className="group-cards">{vaultGroups.filter(g=>`${g.name} ${g.description} ${g.courses.join(' ')}`.toLowerCase().includes(query.toLowerCase())).map(g=><article className="group-card" key={g.id}><div className="group-card-top"><div className="group-avatar large">{groupInitials(g.name)}</div><span className="access-pill">{g.visibility==='private'?'Private':'Discoverable'}</span></div><h3>{g.name}</h3><p>{g.description||`${g.learningStage} Ã‚Â· ${g.courses.join(', ')}`}</p><div className="group-card-bottom"><span><Users size={15}/>{g.members.length} member{g.members.length===1?'':'s'}</span><button onClick={()=>setActiveGroupId(g.id)}>Open group <ArrowRight size={14}/></button></div></article>)}</div>
    {vaultGroups.length===0&&<div className="empty-state"><div className="empty-icon"><Users size={22}/></div><h3>Your study groups start here</h3><p>Create a group for Anatomy, Physiology, Biochemistry or a Clinical discipline. Group data is currently stored on this device only.</p><button className="primary-button" onClick={()=>{setGroupStage(stage);setShowGroupEditor(true)}}><Plus size={15}/> Create your first group</button></div>}</>:<><div className="group-detail-toolbar"><button className="text-link" onClick={()=>setActiveGroupId(null)}>Ã¢â€ Â All groups</button><span className="access-pill">{activeGroup.visibility==='private'?'Private group':'Discoverable group'}</span>{activeGroup.managerIds.includes(accessState.userId??'')?<><button className="mini-action" disabled={membershipLoading} onClick={deleteActiveGroup}>Delete group</button>{activeGroup.managerIds.length>1&&<button className="mini-action" disabled={membershipLoading} onClick={leaveActiveGroup}>Leave group</button>}</>:<button className="mini-action" disabled={membershipLoading} onClick={leaveActiveGroup}>Leave group</button>}</div><section className="panel group-detail-panel"><div className="panel-heading"><div><div className="eyebrow">{activeGroup.learningStage.toUpperCase()} Ã‚Â· {activeGroup.courses.join(' / ')}</div><h2>{activeGroup.name}</h2><p className="subheading">{activeGroup.description||'A focused space for collaborative learning.'}</p></div><span className="group-avatar large">{groupInitials(activeGroup.name)}</span></div><div className="group-detail-stats"><span><Users size={15}/>{activeGroup.members.length} member{activeGroup.members.length===1?'':'s'}</span><span><ShieldCheck size={15}/>{activeGroup.managerIds.includes(accessState.userId??'')?`You are now ${activeGroup.name} Manager`:'Group manager'}</span></div>
{!activeGroup.managerIds.includes(accessState.userId??'')&&(
 <div className="panel" style={{marginTop:18,marginBottom:18,padding:16}}>
  <div className="eyebrow">GROUP MEMBERS</div>
  <h3>Group members</h3>
  {groupMemberDetails.length===0?(
   <p className="subheading">No member details available yet.</p>
  ):groupMemberDetails.map(member=>(
   <div key={member.user_id} style={{display:"flex",alignItems:"center",gap:12,padding:"12px 0",borderBottom:"1px solid var(--border, #ddd)"}}>
    <div>
     <strong>{member.display_name||'Member'}</strong>
     <p className="subheading">{member.member_role==='manager'?'Group manager':'Member'}</p>
    </div>
   </div>
  ))}
 </div>
)}
{activeGroup.managerIds.includes(accessState.userId??'')&&(
 <div className="panel" style={{marginTop:18,marginBottom:18,padding:18}}>
  <div className="panel-heading">
   <div>
    <div className="eyebrow">GROUP ACCESS</div>
    <h3>Create an invitation</h3>
    <p className="subheading">Choose how long your invitation remains valid.</p>
   </div>
  </div>

  <div className="panel" style={{marginBottom:18,padding:16}}>
   <div className="eyebrow">GROUP MEMBERS</div>
   <h3>Manage members</h3>
   {groupMemberDetails.length===0?(
    <p className="subheading">No member details available yet.</p>
   ):groupMemberDetails.map(member=>(
    <div key={member.user_id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,padding:'12px 0',borderBottom:'1px solid var(--border, #ddd)'}}>
     <div>
      <strong>{member.display_name||'Member'}</strong>
      <p className="subheading">{member.member_role==='manager'?'Group manager':'Member'}</p>
     </div>
     <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
      <button className="mini-action" disabled={membershipLoading} onClick={()=>changeGroupManager(member.user_id,member.member_role!=='manager')}>
       {member.member_role==='manager'?'Remove manager':'Make manager'}
      </button>
      {member.member_role!=='manager'&&member.user_id!==accessState.userId&&(
       <button className="mini-action" disabled={membershipLoading} onClick={()=>removeGroupMember(member.user_id,member.display_name||'Member')}>Remove</button>
      )}
     </div>
    </div>
   ))}
  </div>
  <div className="panel" style={{marginBottom:18,padding:16}}>
   <div className="eyebrow">GROUP MEMBERSHIP</div>
   <h3>Pending membership requests</h3>
   {joinRequests.filter(request=>request.group_id===activeGroup.id).length===0?(
    <p className="subheading">No pending membership requests.</p>
   ):joinRequests.filter(request=>request.group_id===activeGroup.id).map(request=>(
    <div key={request.id} style={{padding:'12px 0',borderBottom:'1px solid var(--border, #ddd)'}}>
     <p><strong>Requested by:</strong> {request.display_name||'Member'}</p>
     {request.message&&<p className="subheading">{request.message}</p>}
     <p className="subheading">{new Date(request.created_at).toLocaleString()}</p>
     <div style={{display:'flex',gap:8,marginTop:10}}>
      <button className="primary-button" disabled={membershipLoading} onClick={()=>reviewGroupJoinRequest(request.id,'approved')}>Approve</button>
      <button className="mini-action" disabled={membershipLoading} onClick={()=>reviewGroupJoinRequest(request.id,'rejected')}>Decline</button>
     </div>
    </div>
   ))}
  </div>
  <div className="event-form-grid">
   <label className="event-form-field">
    Expiry amount
    <input
     type="number"
     min="1"
     max="10000"
     value={inviteExpiryAmount}
     disabled={inviteNeverExpires}
     onChange={e=>setInviteExpiryAmount(e.target.value)}
    />
   </label>

   <label className="event-form-field">
    Expiry unit
    <select
     value={inviteExpiryUnit}
     disabled={inviteNeverExpires}
     onChange={e=>setInviteExpiryUnit(e.target.value as typeof inviteExpiryUnit)}
    >
     <option value="hours">Hours</option>
     <option value="days">Days</option>
     <option value="weeks">Weeks</option>
     <option value="months">Months</option>
     <option value="years">Years</option>
    </select>
   </label>
  </div>

  <div className="invite-toggle-row">
  <span>Never expires</span>
  <label className="invite-toggle">
    <input
      type="checkbox"
      checked={inviteNeverExpires}
      onChange={e=>setInviteNeverExpires(e.target.checked)}
    />
    <span className="invite-toggle-track"></span>
  </label>
</div>

<div className="invite-toggle-row">
  <span>Reusable invitation (allow multiple people to join)</span>
  <label className="invite-toggle">
    <input
      type="checkbox"
      checked={inviteReusable}
      onChange={e=>setInviteReusable(e.target.checked)}
    />
    <span className="invite-toggle-track"></span>
  </label>
</div>

  <button
   className="primary-button"
   disabled={membershipLoading||(!inviteNeverExpires&&(!Number.isInteger(Number(inviteExpiryAmount))||Number(inviteExpiryAmount)<1||Number(inviteExpiryAmount)>10000))}
   onClick={createGroupInvite}
  >
   Create invitation
  </button>

  <div className="group-invitation-list">
   {groupInvites.filter(invite=>invite.group_id===activeGroup.id).map(invite=>(
    <div key={invite.id} className="local-share-code" style={{marginTop:12}}>
     <b>Invitation code:</b> {invite.invite_code}
     <p>{invite.expires_at?`Expires ${new Date(invite.expires_at).toLocaleString()}`:'Never expires'}</p>
     <p>{invite.max_uses===null?'Unlimited uses':`${invite.use_count}/${invite.max_uses} uses`}</p>
     {invite.revoked_at?(
      <p><strong>Revoked</strong></p>
     ):(
      <div className="assessment-card-actions">
       <button type="button" className="mini-action" onClick={()=>{
        const link=`${window.location.origin}/?invite=${encodeURIComponent(invite.invite_code)}`;
        void navigator.clipboard.writeText(link)
         .then(()=>setNotice('Invitation link copied.'))
         .catch(()=>setNotice('Could not copy automatically. Copy the invitation code instead.'));
       }}>Copy invitation link</button>
       <button type="button" className="mini-action" disabled={membershipLoading} onClick={()=>revokeGroupInvite(invite.id)}>Revoke invitation</button>
      </div>
     )}
    </div>
   ))}
  </div>
 </div>
)}
<div className="group-activity-heading"><div><div className="eyebrow">SCHEDULED PRACTICE</div><h3>Group activities</h3></div><div className="activity-heading-actions"><label className="activity-completion-control"><span className="sr-only">Filter group activities</span><select className="activity-completion-select" value={groupCompletionFilter} onChange={e=>setGroupCompletionFilter(e.target.value as ActivityCompletionFilter)}><option value="all">All</option><option value="todo">To do</option><option value="done">Done</option></select></label><div className="activity-sort-control"><button type="button" className="activity-sort-button" aria-expanded={showGroupSortMenu} onClick={()=>setShowGroupSortMenu(v=>!v)}>Sort <ChevronDown size={13}/></button>{showGroupSortMenu&&<div className="activity-sort-menu"><button type="button" className={groupActivitySort==='upcoming'?'selected':''} onClick={()=>{setGroupActivitySort('upcoming');setShowGroupSortMenu(false)}}>Upcoming first</button><button type="button" className={groupActivitySort==='recently_created'?'selected':''} onClick={()=>{setGroupActivitySort('recently_created');setShowGroupSortMenu(false)}}>Recently created</button><button type="button" className={groupActivitySort==='oldest_created'?'selected':''} onClick={()=>{setGroupActivitySort('oldest_created');setShowGroupSortMenu(false)}}>Oldest created</button><button type="button" className={groupActivitySort==='latest_scheduled'?'selected':''} onClick={()=>{setGroupActivitySort('latest_scheduled');setShowGroupSortMenu(false)}}>Latest scheduled</button></div>}</div><button className="primary-button" onClick={()=>{setActivityDraftId(null);setActivityOwner('group');setActivityCloseDate('');setActivityCloseTime('');setActivityCourse(activeGroup.courses[0]||(activeGroup.learningStage==='Clinicals'?(clinicalCourses.find(c=>!c.archived)?.name||'Medicine'):'Anatomy'));setActivityFormError('');setActivityTitleError('');setActivityTitle('');setActivityDescription('');setActivityEditorStage('details');setShowActivityEditor(true)}}><Plus size={15}/> New activity</button></div></div>{groupActivities.filter(a=>a.groupId===activeGroup.id).length===0?<p className="fine-print">No activities yet. Create a scheduled practice session or assessment for this group.</p>:filterActivitiesByCompletion(groupActivities.filter(a=>a.groupId===activeGroup.id),groupCompletionFilter,mcqQuestions,mcqAttempts).length===0?<p className="fine-print">No activities in this view. Choose All to see the rest.</p>:<div className="group-activity-list">{sortActivities(filterActivitiesByCompletion(groupActivities.filter(a=>a.groupId===activeGroup.id),groupCompletionFilter,mcqQuestions,mcqAttempts),groupActivitySort).map(a=><div id={`group-activity-${a.id}`} className={`group-activity-card${highlightedActivityId===a.id?' is-highlighted':''}`} key={a.id}><span className="access-pill">{a.status==='published'?'Published':'Draft'} Ã‚Â· {a.format}</span><h4>{a.title}</h4><p>{a.course} Ã‚Â· {new Date(a.scheduledAt).toLocaleString()} Ã‚Â· {a.duration} min</p><small>Access: {a.access==='group_only'?'Group members':a.access==='share_link'?'Share link (local preview)':'Vault discovery'} Ã‚Â· {a.questionCount} question(s) Ã‚Â· {a.attempts==='unlimited'?'Unlimited':a.attempts} attempt(s)</small>{a.shareCode&&<code className="local-share-code">Preview code: {a.shareCode}</code>}<div className="assessment-card-actions">{(a.ownerId===accessState.userId||activeGroup.managerIds.includes(accessState.userId??''))&&<button className="mini-action" disabled={!supportedAssessmentFormats.includes(a.format)} onClick={()=>openAssessmentBuilder(a)}>{a.assessmentPublished?'View questions':'Add / edit questions'} ({a.questionCount})</button>}<button className="mini-action" disabled={a.status!=='published'||!supportedAssessmentFormats.includes(a.format)||a.questionCount===0} onClick={()=>{setAssessmentActivityId(a.id);setShowAssessmentBuilder(false);startMCQAttempt(a);}}>Start practice</button></div><div className="attempt-history">
 <div className="attempt-history-heading">
  <b>Attempt history</b>
  <span>{a.resultsReleasedAt?'Group results released':'Your results'}</span>
 </div>
 {(()=>{
  const visibleAttempts=mcqAttempts
   .filter(at=>at.activityId===a.id&&(a.resultsReleasedAt||at.userId===accessState.userId))
   .slice().sort((x,y)=>y.submittedAt.localeCompare(x.submittedAt));
  const participants=groupAssessmentParticipants.filter(p=>p.activityId===a.id);
  return <>
   {!a.resultsReleasedAt&&<small>Other membersÃ¢â‚¬â„¢ results will appear when everyone has finished or the assessment closes.</small>}
   {a.resultsReleasedAt&&participants.map(p=><div className="attempt-history-row" key={p.userId}>
    <div><b>{p.displayName}</b><small>{p.status.replace('_',' ')} Ã‚Â· {p.attemptCount} attempt(s)</small></div>
   </div>)}
   {visibleAttempts.length===0?<small>No submitted attempts yet.</small>:visibleAttempts.map(at=>{
    const participant=participants.find(p=>p.userId===at.userId);
    return <div className="attempt-history-row" key={at.id}>
     <div><b>{a.resultsReleasedAt?(participant?.displayName??'Member')+' Ã‚Â· ':''}{at.score}/{at.total} marks Ã‚Â· {at.total?Math.round(at.score/at.total*100):0}%</b>
      <small>{new Date(at.submittedAt).toLocaleString()} Ã‚Â· {at.elapsedSeconds!==undefined?`${Math.floor(at.elapsedSeconds/60)}m ${at.elapsedSeconds%60}s`:'Duration unavailable'}</small>
     </div>
     <button className="mini-action" onClick={()=>reviewMCQAttempt(at)}>Review</button>
    </div>;
   })}
  </>;
 })()}
</div></div>)}</div>}</section><div className="info-strip"><ShieldCheck size={18}/><span>Group creation and creator membership are saved to your account. Group activities, assessment questions, attempts and preview codes are saved only in this browser. Real invitations and shared access require server-side access checks.</span></div></>}
   </>}
   {section==='Schedule'&&<>
    <div className="page-intro calendar-page-intro"><div><div className="eyebrow">MAKE SPACE FOR LEARNING</div><h1>My schedule <span className="wave">Ã¢Å“Â³</span></h1><p className="subheading">Plan your academic commitments and personal time in one place.</p></div><button className="primary-button" onClick={()=>openNewEvent()}><Plus size={16}/> Add event</button></div>
    <div className="calendar-workspace">
     <section className="panel calendar-main-panel">
      <div className="calendar-toolbar"><div><div className="eyebrow">YOUR PLANNER</div><h2>{calendarHeading}</h2></div><div className="calendar-toolbar-actions"><button className="calendar-icon-button" aria-label="Previous period" onClick={()=>{if(calendarView==='Month'||calendarView==='Agenda')setCalendarMonth(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()-1,1));else{const d=new Date(selectedDateObj);d.setDate(d.getDate()-(calendarView==='Week'?7:1));setSelectedDate(localDateKey(d));setCalendarMonth(new Date(d.getFullYear(),d.getMonth(),1));}}}>Ã¢â‚¬Â¹</button><button className="calendar-today-button" onClick={()=>{const now=new Date();setCalendarMonth(new Date(now.getFullYear(),now.getMonth(),1));setSelectedDate(localDateKey(now));}}>Today</button><button className="calendar-icon-button" aria-label="Next period" onClick={()=>{if(calendarView==='Month'||calendarView==='Agenda')setCalendarMonth(new Date(calendarMonth.getFullYear(),calendarMonth.getMonth()+1,1));else{const d=new Date(selectedDateObj);d.setDate(d.getDate()+(calendarView==='Week'?7:1));setSelectedDate(localDateKey(d));setCalendarMonth(new Date(d.getFullYear(),d.getMonth(),1));}}}>Ã¢â‚¬Âº</button><label className="calendar-view-select-wrap"><span className="sr-only">Calendar view</span><select className="calendar-view-select" aria-label="Calendar view" value={calendarView} onChange={e=>setCalendarView(e.target.value as typeof calendarView)}><option value="Day">Day</option><option value="Week">Week</option><option value="Month">Month</option><option value="Agenda">Agenda</option></select><ChevronDown size={14} aria-hidden="true"/></label><button className="calendar-icon-button" aria-label="Calendar preferences" title="Calendar preferences" onClick={()=>setShowCalendarPreferences(true)}><Settings2 size={16}/></button></div></div>
      {calendarView==='Month'?<><div className="calendar-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><span key={d}>{d}</span>)}</div><div className="calendar-month-grid">{calendarDays.map((day,i)=>{const key=localDateKey(day);const dayEvents=eventsForDate(key);return <button key={key} className={`calendar-day ${day.getMonth()!==calendarMonth.getMonth()?'outside-month':''} ${key===localDateKey(new Date())?'is-today':''} ${key===selectedDate?'is-selected':''}`} onClick={()=>setSelectedDate(key)}><span className="calendar-day-number">{day.getDate()}</span><span className="calendar-day-dots">{dayEvents.slice(0,3).map(e=><i key={e.id} className={`event-dot dot-${e.category.toLowerCase()}`} title={e.title}/>)}</span>{dayEvents.length>0&&<span className="calendar-day-count">{dayEvents.length} {dayEvents.length===1?'event':'events'}</span>}</button>})}</div></>:<div className="agenda-list">{visibleAgendaDays.map(d=>{const key=localDateKey(d);const items=eventsForDate(key);return <div className="agenda-day" key={key}><div className="agenda-date"><b>{d.toLocaleDateString(undefined,{weekday:'short'})}</b><span>{d.getDate()}</span></div><div className="agenda-items">{items.length?items.map(e=><button key={e.id} className="agenda-event" onClick={()=>openEditEvent(e)}><span className={`event-dot dot-${e.category.toLowerCase()}`}/><span><b>{e.title}</b><small>{e.start}Ã¢â‚¬â€œ{e.end} Ã‚Â· {e.category}</small></span></button>):<span className="agenda-none">No events</span>}</div></div>})}</div>}
     </section>
     <aside className="calendar-side-column"><section className="panel selected-day-panel"><div className="selected-day-heading"><div><div className="eyebrow">SELECTED DAY</div><h3>{selectedDateLabel}</h3></div><button className="calendar-icon-button" aria-label="Add event on selected day" onClick={()=>openNewEvent(selectedDate)}><Plus size={17}/></button></div><div className="selected-day-events">{eventsForDate(selectedDate).length?eventsForDate(selectedDate).map(e=><article className="calendar-event-card" key={e.id}><div className={`event-accent accent-${e.category.toLowerCase()}`}/><div className="calendar-event-copy"><span className="event-category">{e.category}{e.recurrence==='weekly'?' Ã‚Â· Weekly':''}</span><b>{e.title}</b><small><Clock3 size={13}/>{e.start}Ã¢â‚¬â€œ{e.end}</small>{e.location&&<small>{e.location}</small>}{e.notes&&<p>{e.notes}</p>}</div><button className="event-edit-button" onClick={()=>openEditEvent(e)}>Edit</button></article>):<div className="calendar-empty-day"><div className="empty-icon"><CalendarDays size={20}/></div><b>Nothing planned yet</b><span>Add an event to this day when you're ready.</span><button className="text-link" onClick={()=>openNewEvent(selectedDate)}>+ Add an event</button></div>}</div></section>
      <section className="panel calendar-connection-panel"><div className="connection-icon"><CalendarDays size={18}/></div><div><span className="eyebrow">CALENDAR CONNECTION</span><h3>Google Calendar</h3><p>Connect your Google account in a later integration step to sync events and receive Google-managed reminders outside Vault.</p><span className="connection-status">Not connected Ã‚Â· Coming in a later milestone</span></div></section>
      <div className="calendar-local-note"><ShieldCheck size={15}/><span>Your events are currently saved only in this browser on this device. They are not synced or backed up.</span></div>
     </aside>
    </div>
   </>}
   {section==='Profile'&&<><div className="page-intro"><div className="eyebrow">YOUR ACCOUNT</div><h1>Profile <span className="wave">Ã¢Å“Â³</span></h1><p className="subheading">Your identity and preferences in Vault.</p></div><AccountAccessPanel stage={stage} onProfileNameChange={setAccountProfileName} onAccessStateChange={setAccessState} showProfileDetails/><div className="profile-settings"><div className="setting-row appearance-setting-row"><div className="setting-icon"><Sun size={18}/></div><div className="appearance-setting-copy"><b>Appearance</b><span>Choose how Vault looks</span></div><select className="appearance-select" aria-label="Appearance preference" value={themePreference} onChange={e=>applyThemePreference(e.target.value as 'system'|'light'|'dark')}><option value="system">Automatic</option><option value="light">Light</option><option value="dark">Dark</option></select></div><button className="setting-row setting-stage-button" onClick={openStageSettings}><div className="setting-icon"><GraduationCap size={18}/></div><div><b>Learning stage</b><span>{stage} Ã‚Â· Change your primary stage</span></div><ChevronDown size={17}/></button><button type="button" className="setting-row setting-stage-button" onClick={()=>go('Collections')}><div className="setting-icon"><Bookmark size={18}/></div><div><b>My collections</b><span>Your saved learning resources</span></div><ArrowRight size={17}/></button><div className="setting-row"><div className="setting-icon"><Activity size={18}/></div><div><b>My progress</b><span>Your personal learning history</span></div><ArrowRight size={17}/></div><div className="setting-row"><div className="setting-icon"><ShieldCheck size={18}/></div><div><b>Privacy and data</b><span>Sharing and account controls</span></div><ArrowRight size={17}/></div>
<button type="button" className="setting-row" onClick={exportPersonalBackup}>
 <div className="setting-icon"><ShieldCheck size={18}/></div>
 <div><b>Export personal backup</b><span>Download your personal Vault data as JSON</span></div>
 <ArrowRight size={17}/>
</button>
<button type="button" className="setting-row" onClick={()=>{setRestoreBackupError('');setRestoreBackupPreview(null);setRestoreBackupData(null);setRestoreBackupName('');setShowRestoreBackup(true);}}>
 <div className="setting-icon"><ShieldCheck size={18}/></div>
 <div><b>Restore personal backup</b><span>Merge data from a previous Vault backup</span></div>
 <ArrowRight size={17}/>
</button>
</div>
{showRestoreBackup&&<div className="event-editor-backdrop" role="presentation">
 <section className="event-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="restore-backup-title">
  <div className="event-editor-heading">
   <div><div className="eyebrow">ACCOUNT RECOVERY</div><h2 id="restore-backup-title">Restore personal backup</h2><p className="subheading">Choose a Vault JSON backup to inspect before restoring.</p></div>
   <button type="button" className="calendar-icon-button" aria-label="Close" disabled={restoreBackupBusy} onClick={()=>setShowRestoreBackup(false)}><X size={18}/></button>
  </div>
  <label className="event-form-field full">Backup file
   <input type="file" accept=".json,application/json" disabled={restoreBackupBusy} onChange={e=>handleRestoreBackupFile(e.target.files?.[0]??null)}/>
  </label>
  {restoreBackupName&&<p className="fine-print">Selected file: <b>{restoreBackupName}</b></p>}
  {restoreBackupPreview&&<div className="assessment-config-strip">
   <span>{restoreBackupPreview.calendarEvents} calendar events</span>
   <span>{restoreBackupPreview.clinicalCatalogue} catalogue entries</span>
   <span>{restoreBackupPreview.personalActivities} personal activities</span>
   <span>{restoreBackupPreview.personalQuestions} questions</span>
   <span>{restoreBackupPreview.personalAttempts} attempts</span>
   <span>{restoreBackupPreview.duplicates} possible duplicates</span>
  </div>}
  {restoreBackupPreview&&<p className="fine-print">Restore adds records that are missing. Existing records are kept and never overwritten. Group activities are not restored.</p>}
  {restoreBackupError&&<div className="activity-form-error-summary" role="alert">{restoreBackupError}</div>}
  <div className="event-editor-actions">
   <span/>
   <button type="button" className="outline-button" disabled={restoreBackupBusy} onClick={()=>{setShowRestoreBackup(false);setRestoreBackupData(null);setRestoreBackupPreview(null);setRestoreBackupError('');setRestoreBackupName('');}}>Cancel</button>
   <button type="button" className="primary-button" disabled={!restoreBackupPreview||!restoreBackupData||restoreBackupBusy} onClick={confirmRestoreBackup}>{restoreBackupBusy?'RestoringÃ¢â‚¬Â¦':'Restore backup'}</button>
  </div>
 </section>
</div>}
</>}
   {section==='Collections'&&<CollectionsView/>}
   {showGroupEditor&&<div className="event-editor-backdrop" role="presentation"><section className="event-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="group-editor-title"><div className="event-editor-heading"><div><div className="eyebrow">STUDY TOGETHER</div><h2 id="group-editor-title">Create a group</h2></div><button className="calendar-icon-button" onClick={()=>setShowGroupEditor(false)} aria-label="Close"><X size={18}/></button></div><div className="event-form-grid"><label className="event-form-field full">Group name<input value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="e.g. Upper limb revision circle"/></label><label className="event-form-field full">Purpose <span className="optional-label">Optional</span><textarea rows={2} value={groupDescription} onChange={e=>setGroupDescription(e.target.value)} placeholder="What will members work on together?"/></label><label className="event-form-field">Learning stage<select value={groupStage} onChange={e=>setGroupStage(e.target.value as LearningStage)}><option>Preclinicals</option><option>Clinicals</option></select></label><label className="event-form-field">Group visibility<select value={groupVisibility} onChange={e=>setGroupVisibility(e.target.value as 'private'|'discoverable')}><option value="private">Private Ã‚Â· Invite-based later</option><option value="discoverable">Discoverable Ã‚Â· Later directory</option></select></label></div><div className="event-editor-actions"><span/><button className="outline-button" onClick={()=>setShowGroupEditor(false)}>Cancel</button><button className="primary-button" onClick={createLocalGroup}>Create group</button></div></section></div>}
   {showActivityEditor&&(activityOwner==='personal'||activeGroup)&&<div className="event-editor-backdrop" role="presentation"><section className="event-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="activity-editor-title"><div className="event-editor-heading"><div><div className="eyebrow">{activityOwner==='personal'?'PERSONAL LEARNING':'GROUP PRACTICE'}</div><h2 id="activity-editor-title">{activityOwner==='personal'?'Create a personal assessment':'Create a group activity'}</h2></div><button className="calendar-icon-button" onClick={()=>setShowActivityEditor(false)} aria-label="Close"><X size={18}/></button></div><div className="event-form-grid"><label className={activityTitleError?"event-form-field full invalid-field":"event-form-field full"}>Activity title<input autoFocus required aria-invalid={!!activityTitleError} aria-describedby={activityTitleError?"activity-title-error":undefined} value={activityTitle} onChange={e=>{setActivityTitle(e.target.value);if(e.target.value.trim()){setActivityTitleError('');setActivityFormError('')}}} placeholder="e.g. Upper limb spot test"/>{activityTitleError&&<span id="activity-title-error" className="field-error" role="alert">{activityTitleError}</span>}</label><label className="event-form-field full">Instructions <span className="optional-label">Optional</span><textarea rows={2} value={activityDescription} onChange={e=>setActivityDescription(e.target.value)} placeholder="What should participants prepare?"/></label><label className="event-form-field">Format<select value={activityFormat} onChange={e=>setActivityFormat(e.target.value)}>{['MCQ','Multiple response','True/false','Matching','Fill in the gap','Short answer','Essay','Case-based','Short OSCE','Long OSCE','Steeplechase','Image identification','Practical checklist'].map(f=><option key={f}>{f}</option>)}</select></label><label className="event-form-field">Course / discipline<input list="activity-course-suggestions" value={activityCourse} onChange={e=>setActivityCourse(e.target.value)} placeholder="Type a course or discipline"/><datalist id="activity-course-suggestions">{[...new Set([...(activeGroup?.courses||[]),...(activityOwner==='personal'?(stage==='Clinicals'?clinicalCourses.filter(c=>!c.archived).map(c=>c.name):['Anatomy','Physiology','Biochemistry']):(activeGroup?.learningStage==='Clinicals'?clinicalCourses.filter(c=>!c.archived).map(c=>c.name):['Anatomy','Physiology','Biochemistry']))])].map(c=><option key={c} value={c}/>)}</datalist></label>{activityEditorStage==='rules'&&<><label className="event-form-field">Date<input type="date" value={activityDate} onChange={e=>setActivityDate(e.target.value)}/></label><label className="event-form-field">Start time<input type="time" value={activityTime} onChange={e=>setActivityTime(e.target.value)}/><button type="button" className="outline-button" onClick={()=>{const now=new Date();setActivityDate(localDateKey(now));setActivityTime(`${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`)}}>Now</button></label>{activityOwner==='group'&&<><label className="event-form-field">Closing date<input type="date" required value={activityCloseDate} onChange={e=>setActivityCloseDate(e.target.value)}/></label><label className="event-form-field">Closing time<input type="time" required value={activityCloseTime} onChange={e=>setActivityCloseTime(e.target.value)}/></label></>}<label className="event-form-field">Duration (minutes)<input type="number" min="1" max="600" value={activityDuration} onChange={e=>setActivityDuration(Math.max(1,Number(e.target.value)))}/></label><label className="event-form-field">Question count<input type="number" min="1" max="500" value={activityQuestionCount} onChange={e=>setActivityQuestionCount(Math.max(1,Number(e.target.value)))}/></label>{activityOwner==='group'?<label className="event-form-field">Access<select value={activityAccess} onChange={e=>setActivityAccess(e.target.value as LocalActivity['access'])}><option value="group_only">Group members only</option><option value="share_link">Share-link preview</option><option value="vault_discovery">Vault-wide discovery preview</option></select></label>:<div className="event-form-field"><span>Visibility</span><div className="access-pill">Private Ã‚Â· only you</div></div>}<label className="event-form-field">Attempts<select value={activityAttempts} onChange={e=>setActivityAttempts(e.target.value as '1'|'2'|'custom'|'unlimited')}><option value="1">1 attempt</option><option value="2">2 attempts</option><option value="custom">Custom</option><option value="unlimited">Unlimited</option></select></label>{activityAttempts==='custom'&&<label className="event-form-field">Custom attempts<input type="number" min="1" max="1000" step="1" value={activityCustomAttempts} onChange={e=>setActivityCustomAttempts(e.target.value)} placeholder="Enter attempt limit"/></label>}<label className="event-form-field">Feedback<select value={activityFeedback} onChange={e=>setActivityFeedback(e.target.value as LocalActivity['feedback'])}><option value="after_each">After each question</option><option value="after_submission">After submission</option><option value="never">No feedback</option></select></label><label className="notification-toggle full"><input type="checkbox" checked={activityShuffle} onChange={e=>setActivityShuffle(e.target.checked)}/> Shuffle questions (configuration preview)</label></>}</div><p className="fine-print">{activityOwner==='personal'?'This assessment belongs to your Vault account and is private to you. You can add questions and manage your assessment from your personal workspace.':'This creates a group activity record and assessment configuration preview only. It does not yet contain questions, score attempts or enforce access outside this browser.'}</p><div className="event-editor-actions">{supportedAssessmentFormats.includes(activityFormat)?(activityEditorStage==='details'?<><span/><button className="primary-button" onClick={()=>createLocalActivity(false,true)}>Continue to questions</button></>:<><span/><button className="outline-button" onClick={()=>{setShowActivityEditor(false);setShowAssessmentBuilder(true)}}>Back to questions</button><button className="primary-button" onClick={publishAssessment}>Publish to Vault</button></>):<><span/><button className="outline-button" onClick={()=>createLocalActivity(false)}>Save draft</button><button className="primary-button" onClick={()=>createLocalActivity(true)}>Publish to Vault</button></>}</div>{activityFormError&&<div className="activity-form-error-summary" role="alert" aria-live="assertive"><strong>We couldn't create this activity.</strong><span>{activityFormError}</span><span>Check the field highlighted in red above.</span></div>}</section></div>}
   {showAssessmentBuilder&&selectedAssessmentActivity&&<div className="event-editor-backdrop" role="presentation"><section className="event-editor-dialog assessment-dialog" role="dialog" aria-modal="true" aria-labelledby="assessment-builder-title"><div className="event-editor-heading"><div><div className="eyebrow">ASSESSMENT BUILDER</div><h2 id="assessment-builder-title">{selectedAssessmentActivity.title}</h2><p className="subheading">Add questions to this scheduled activity. The activity format is selected by default; you can change the format for individual questions.</p></div><button className="calendar-icon-button" onClick={()=>setShowAssessmentBuilder(false)} aria-label="Close"><X size={18}/></button></div><div className="assessment-config-strip"><span><Clock3 size={14}/> {selectedAssessmentActivity.duration} min</span><span>{selectedAssessmentActivity.attempts==='unlimited'?'Unlimited attempts':`${selectedAssessmentActivity.attempts} attempt(s)`}</span><span>{selectedAssessmentActivity.shuffle?'Question shuffle on':'Question shuffle off'}</span><span>{selectedAssessmentActivity.feedback.replace(/_/g,' ')}</span></div><div className="assessment-builder-grid"><div className="assessment-question-form"><h3>{editingMCQId?'Edit question':'Add a question'}</h3>{selectedAssessmentActivity.assessmentPublished&&<p className="assessment-locked-note">This assessment is published. Its questions are locked to protect recorded attempts.</p>}<label className="event-form-field">Question format<select disabled={!!selectedAssessmentActivity.assessmentPublished} value={mcqKind} onChange={e=>{const kind=e.target.value as 'single'|'multiple'|'true_false'|'matching'|'fill_blank'|'practical'|'image_identification';setMcqKind(kind);setMcqCorrectIndex(0);setMcqCorrectIndices(kind==='multiple'?[0,1]:[0]);if(kind==='true_false')setMcqOptions(['True','False','','']);else if(mcqKind==='true_false')setMcqOptions(['','','','']);}}><option value="single">Single best answer (MCQ)</option><option value="multiple">Multiple response</option><option value="true_false">True / False</option><option value="matching">Matching</option><option value="fill_blank">Fill in the gap</option><option value="practical">Practical / OSCE station</option><option value="image_identification">Image-based identification</option></select></label><label className={`event-form-field full ${mcqError&&!mcqPrompt.trim()?'invalid-field':''}`}>Question<input disabled={!!selectedAssessmentActivity.assessmentPublished} value={mcqPrompt} onChange={e=>setMcqPrompt(e.target.value)} placeholder={mcqKind==='practical'?'Describe the task the candidate must perform':mcqKind==='image_identification'?'What should the learner identify in this image?':'Enter the question stem'}/></label>{['practical','image_identification'].includes(mcqKind)&&<div className="event-form-field full practical-authoring-panel"><label className="event-form-field full">Station label <span className="optional-label">Optional</span><input value={mcqStationTitle} disabled={!!selectedAssessmentActivity.assessmentPublished} onChange={e=>setMcqStationTitle(e.target.value)} placeholder="e.g. Station 1 Ã‚Â· Identify the structure"/></label><label className="event-form-field full">Station instructions <span className="optional-label">Optional</span><textarea rows={2} value={mcqStationInstructions} disabled={!!selectedAssessmentActivity.assessmentPublished} onChange={e=>setMcqStationInstructions(e.target.value)} placeholder="Candidate instructions, task or clinical context"/></label><label className="event-form-field">Station time (minutes)<input type="number" min="1" max="60" value={mcqStationDuration} disabled={!!selectedAssessmentActivity.assessmentPublished} onChange={e=>setMcqStationDuration(Math.max(1,Number(e.target.value)))}/></label><label className="event-form-field full">Station image <span className="optional-label">Optional for practical stations; required for image identification</span><input type="file" accept="image/*" disabled={!!selectedAssessmentActivity.assessmentPublished} onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>600000){setMcqError('Choose an image under 600 KB to protect this browserÃ¢â‚¬â„¢s local storage.');e.currentTarget.value='';return;}const reader=new FileReader();reader.onload=()=>{if(typeof reader.result==='string'){setMcqImageData(reader.result);setMcqError('');}};reader.readAsDataURL(file);}}/></label>{mcqImageData&&<div className="practical-image-preview"><img src={mcqImageData} alt="Uploaded station reference"/><button type="button" className="mini-action danger" disabled={!!selectedAssessmentActivity.assessmentPublished} onClick={()=>setMcqImageData('')}>Remove image</button></div>}{mcqKind==='practical'?<div className="event-form-field full"><b>Performance checklist <span className="optional-label">Optional</span></b><p className="fine-print">Use this only when the station has specific observable steps to assess. During local practice, learners tick the steps they believe they completed; this is self-check scoring, not examiner marking. Leave it empty if the station does not need a checklist.</p>{mcqChecklistItems.map((item,index)=><div className="mcq-option-row" key={index}><input value={item} disabled={!!selectedAssessmentActivity.assessmentPublished} onChange={e=>setMcqChecklistItems(current=>current.map((v,i)=>i===index?e.target.value:v))} placeholder={`Checklist criterion ${index+1}`}/><button type="button" className="mini-action danger" disabled={!!selectedAssessmentActivity.assessmentPublished} onClick={()=>setMcqChecklistItems(current=>current.filter((_,i)=>i!==index))}>Remove</button></div>)}<button type="button" className="outline-button" disabled={!!selectedAssessmentActivity.assessmentPublished||mcqChecklistItems.length>=12} onClick={()=>setMcqChecklistItems(current=>[...current,''])}>Add checklist item</button></div>:<label className="event-form-field full">Accepted identification <input value={mcqCorrectText} disabled={!!selectedAssessmentActivity.assessmentPublished} onChange={e=>setMcqCorrectText(e.target.value)} placeholder="e.g. Median nerve"/><small className="fine-print">Automatic marking ignores capitalisation and surrounding spaces; other spelling must match exactly.</small></label>}</div>}{mcqKind==='matching'?<div className="mcq-option-editor"><p className="fine-print">Enter each correct left-to-right pair. Learners will match the left items to the right items.</p>{mcqMatchingPairs.map((pair,index)=><div className="mcq-option-row" key={index}><input aria-label={`Left matching item ${index+1}`} disabled={!!selectedAssessmentActivity.assessmentPublished} value={pair.left} onChange={e=>setMcqMatchingPairs(current=>current.map((item,i)=>i===index?{...item,left:e.target.value}:item))} placeholder={`Left item ${index+1}`}/><span>Ã¢â€ â€</span><input aria-label={`Right matching item ${index+1}`} disabled={!!selectedAssessmentActivity.assessmentPublished} value={pair.right} onChange={e=>setMcqMatchingPairs(current=>current.map((item,i)=>i===index?{...item,right:e.target.value}:item))} placeholder={`Matching answer ${index+1}`}/><button type="button" className="mini-action danger" disabled={!!selectedAssessmentActivity.assessmentPublished||mcqMatchingPairs.length<=2} onClick={()=>setMcqMatchingPairs(current=>current.filter((_,i)=>i!==index))}>Remove</button></div>)}<button type="button" className="outline-button" disabled={!!selectedAssessmentActivity.assessmentPublished||mcqMatchingPairs.length>=8} onClick={()=>setMcqMatchingPairs(current=>[...current,{left:'',right:''}])}>Add pair</button></div>:mcqKind==='fill_blank'?<label className="event-form-field full">Accepted answer<input disabled={!!selectedAssessmentActivity.assessmentPublished} value={mcqCorrectText} onChange={e=>setMcqCorrectText(e.target.value)} placeholder="Enter the correct word or phrase"/><small className="fine-print">The learner types an answer. Matching ignores capitalisation and surrounding spaces; spelling must otherwise match exactly.</small></label>:<div className="mcq-option-editor">{(mcqKind==='true_false'?['True','False']:mcqOptions).map((option,index)=><div className="mcq-option-row" key={index}><label className="mcq-correct-choice"><input disabled={!!selectedAssessmentActivity.assessmentPublished} type={mcqKind==='multiple'?'checkbox':'radio'} name="mcq-correct" checked={mcqKind==='multiple'?mcqCorrectIndices.includes(index):mcqCorrectIndex===index} onChange={()=>{if(mcqKind==='multiple')setMcqCorrectIndices(current=>current.includes(index)?current.filter(v=>v!==index):[...current,index]);else{setMcqCorrectIndex(index);setMcqCorrectIndices([index]);}}}/><span>{String.fromCharCode(65+index)}</span></label>{mcqKind==='true_false'?<span>{option}</span>:<input disabled={!!selectedAssessmentActivity.assessmentPublished} aria-label={`Option ${index+1}`} value={option} onChange={e=>setMcqOptions(current=>current.map((v,i)=>i===index?e.target.value:v))} placeholder={`Answer option ${index+1}`}/>}</div>)}</div>}<p className="fine-print">{mcqKind==='multiple'?'Select every correct answer. Learners must select the complete correct set.':mcqKind==='true_false'?'Choose whether the statement is true or false.':mcqKind==='matching'?'All pairs must be matched correctly to earn the points.':mcqKind==='fill_blank'?'Learners enter the missing word or phrase.':'Select one correct answer.'}</p><label className="event-form-field full">Explanation <span className="optional-label">Optional</span><textarea disabled={!!selectedAssessmentActivity.assessmentPublished} rows={2} value={mcqExplanation} onChange={e=>setMcqExplanation(e.target.value)} placeholder="Explain why the correct answer is right"/></label><label className="event-form-field">Points<input disabled={!!selectedAssessmentActivity.assessmentPublished} type="number" min="1" max="100" value={mcqPoints} onChange={e=>setMcqPoints(e.target.value)}/></label><label className="event-form-field">Topic / tag <span className="optional-label">Optional</span><input disabled={!!selectedAssessmentActivity.assessmentPublished} value={mcqTopic} onChange={e=>setMcqTopic(e.target.value)} placeholder="e.g. Upper limb"/></label><label className="event-form-field">Difficulty<select disabled={!!selectedAssessmentActivity.assessmentPublished} value={mcqDifficulty} onChange={e=>setMcqDifficulty(e.target.value as 'Easy'|'Moderate'|'Difficult')}><option>Easy</option><option>Moderate</option><option>Difficult</option></select></label>{mcqError&&<div className="assessment-validation-alert" role="alert"><strong>Action needed</strong><span>{mcqError}</span></div>}{!selectedAssessmentActivity.assessmentPublished&&<div className="mcq-form-actions"><button className="primary-button" onClick={saveMCQQuestion}>{editingMCQId?'Save changes':<><Plus size={15}/> Save question</>}</button>{editingMCQId&&<button className="outline-button" onClick={cancelEditMCQ}>Cancel edit</button>}</div>}</div><div className="assessment-question-list"><div className="assessment-list-heading"><h3>My questions</h3><span>{authorQuestionsForAssessment.length}</span></div><div className="question-bank-tools"><input aria-label="Search questions or topics" value={questionFilter} onChange={e=>setQuestionFilter(e.target.value)} placeholder="Search question or topic"/><select aria-label="Filter by difficulty" value={questionDifficultyFilter} onChange={e=>setQuestionDifficultyFilter(e.target.value)}><option>All</option><option>Easy</option><option>Moderate</option><option>Difficult</option></select></div><div className="question-bank-toolbar"><span>{visibleAssessmentQuestions.length} shown</span><button className="mini-action" onClick={()=>setShowAssessmentPreview(v=>!v)}>{showAssessmentPreview?'Hide preview':'Preview assessment'}</button></div>{showAssessmentPreview&&<div className="assessment-preview-panel"><b>Learner preview</b><p>Questions appear in this order. Correct answers and explanations are hidden.</p>{authorQuestionsForAssessment.map((q,index)=><article key={q.id}><span>QUESTION {index+1}</span><b>{q.prompt}</b>{['practical','image_identification'].includes(q.kind||'')&&q.imageData&&<img className="assessment-question-image" src={q.imageData} alt="Station reference"/>}{q.kind==='practical'&&<div><p>{q.stationTitle||'Practical station'} Ã‚Â· {q.stationDuration||5} min</p>{q.stationInstructions&&<p>{q.stationInstructions}</p>}<ul>{(q.checklistItems||[]).map((item,i)=><li key={i}>{item}</li>)}</ul></div>}{q.kind==='image_identification'&&<p>Identify the structure / finding shown.</p>}{q.kind==='matching'?<div><p>Match each item:</p><ol>{(q.matchingPairs||[]).map((pair,i)=><li key={i}>{pair.left}</li>)}</ol><p>Available matches: {(q.matchingPairs||[]).slice().reverse().map(pair=>pair.right).join(' Ã‚Â· ')}</p></div>:q.kind==='fill_blank'?<p>Typed response: ______</p>:<ol type="A">{q.options.map((option,i)=><li key={i}>{option}</li>)}</ol>}</article>)}</div>}{questionsForAssessment.length===0?<p className="fine-print">No questions yet. Add your first question.</p>:visibleAssessmentQuestions.length===0?<p className="fine-print">No questions match these filters.</p>:visibleAssessmentQuestions.map((q,index)=><article className="assessment-question-item" key={q.id}><div><span className="eyebrow">QUESTION {questionsForAssessment.findIndex(item=>item.id===q.id)+1} Ã‚Â· {q.kind==='multiple'?'MULTIPLE RESPONSE':q.kind==='true_false'?'TRUE / FALSE':q.kind==='matching'?'MATCHING':q.kind==='fill_blank'?'FILL IN THE GAP':q.kind==='practical'?'PRACTICAL STATION':q.kind==='image_identification'?'IMAGE IDENTIFICATION': 'MCQ'} Ã‚Â· {q.points} PT{q.points===1?'':'S'} Ã‚Â· {q.difficulty||'Moderate'}</span>{q.stationTitle&&<small className="question-topic-tag">{q.stationTitle} Ã‚Â· {q.stationDuration||5} min</small>}<b>{q.prompt}</b>{q.topic&&<small className="question-topic-tag">{q.topic}</small>}{['practical','image_identification'].includes(q.kind||'')&&q.imageData&&<img className="assessment-question-image" src={q.imageData} alt="Station reference"/>}{q.kind==='practical'&&<div><p>{q.stationTitle||'Practical station'} Ã‚Â· {q.stationDuration||5} min</p>{q.stationInstructions&&<p>{q.stationInstructions}</p>}<ul>{(q.checklistItems||[]).map((item,i)=><li key={i}>{item}</li>)}</ul></div>}{q.kind==='image_identification'&&<p>Accepted identification: <b>{q.correctText}</b></p>}{q.kind==='matching'?<ol>{(q.matchingPairs||[]).map((pair,i)=><li key={i}>{pair.left} Ã¢â€ â€ {pair.right}</li>)}</ol>:q.kind==='fill_blank'?<p>Accepted answer: <b>{q.correctText}</b></p>:<ol type="A">{q.options.map((o,i)=><li key={i} className={(q.correctIndices||[q.correctIndex]).includes(i)?'correct-option':''}>{o}{(q.correctIndices||[q.correctIndex]).includes(i)?' Ã¢Å“â€œ':''}</li>)}</ol>}{q.explanation&&<small>{q.explanation}</small>}</div><div className="mcq-question-actions"><button className="mini-action" title="Move question up" aria-label="Move question up" disabled={!!selectedAssessmentActivity.assessmentPublished||questionsForAssessment.findIndex(item=>item.id===q.id)===0} onClick={()=>moveMCQQuestion(q.id,-1)}>Ã¢â€ â€˜</button><button className="mini-action" title="Move question down" aria-label="Move question down" disabled={!!selectedAssessmentActivity.assessmentPublished||questionsForAssessment.findIndex(item=>item.id===q.id)===questionsForAssessment.length-1} onClick={()=>moveMCQQuestion(q.id,1)}>Ã¢â€ â€œ</button><button className="mini-action" disabled={!!selectedAssessmentActivity.assessmentPublished} onClick={()=>beginEditMCQ(q)}>Edit</button><button className="mini-action danger" disabled={!!selectedAssessmentActivity.assessmentPublished} onClick={()=>deleteMCQQuestion(q.id)}>Remove</button></div></article>)}</div></div>{mcqError&&questionsForAssessment.length===0&&<div className="assessment-validation-alert" role="alert"><strong>Action needed</strong><span>{mcqError}</span></div>}<div className="event-editor-actions"><span className="fine-print">Text questions sync to Vault. Image-bearing questions remain on this device until Drive integration.</span>{selectedAssessmentActivity.assessmentPublished?<button className="outline-button" onClick={()=>setShowAssessmentBuilder(false)}>Done</button>:<button className="outline-button assessment-back-button" onClick={()=>{setActivityEditorStage('details');setShowAssessmentBuilder(false);setShowActivityEditor(true)}}>Back to details</button>}<button className="primary-button" disabled={!supportedAssessmentFormats.includes(selectedAssessmentActivity.format)||!!selectedAssessmentActivity.assessmentPublished} onClick={returnAssessmentToRules}>{selectedAssessmentActivity.assessmentPublished?'Assessment published':'Assessment rules'}</button></div><p className="fine-print">Publishing saves the assessment status to Vault and locks editing in this workspace. Immutable assessment versions and multi-user delivery are not connected yet.</p></section></div>}
   {showAssessmentAttempt&&selectedAssessmentActivity&&<div className="event-editor-backdrop" role="presentation"><section className="event-editor-dialog assessment-dialog" role="dialog" aria-modal="true" aria-labelledby="assessment-attempt-title"><div className="event-editor-heading"><div><div className="eyebrow">PRACTICE ATTEMPT</div><h2 id="assessment-attempt-title">{selectedAssessmentActivity.title}</h2><p className="subheading">{attemptQuestionOrder.length} questions Ã‚Â· {selectedAssessmentActivity.duration} minutes</p></div><button className="calendar-icon-button" onClick={()=>{setShowAssessmentAttempt(false);setAttemptResult(null)}} aria-label="Close"><X size={18}/></button></div>{attemptResult?<div className="assessment-result-panel"><div className="assessment-result-score">{attemptResult.score}<span> / {attemptResult.total}</span></div><h3>Practice submitted</h3><p>{attemptResult.total?Math.round(attemptResult.score/attemptResult.total*100):0}% Ã‚Â· Submitted {new Date(attemptResult.submittedAt).toLocaleString()}</p><div className="attempt-result-meta"><span><b>Started:</b> {attemptResult.startedAt?new Date(attemptResult.startedAt).toLocaleString():'Not available for this older attempt'}</span><span><b>Time taken:</b> {attemptResult.elapsedSeconds!==undefined?`${Math.floor(attemptResult.elapsedSeconds/60)} min ${attemptResult.elapsedSeconds%60} sec`:'Not recorded for this older attempt'}</span></div>{selectedAssessmentActivity.ownerType==='personal'&&selectedAssessmentActivity.feedback!=='never'&&attemptQuestionOrder.map((id,index)=>{const q=mcqQuestions.find(item=>item.id===id);if(!q)return null;return <article className="assessment-review-item" key={id}><b>{index+1}. {q.prompt}</b><p className={localAnswerIsCorrect(q,attemptResult.answers[id])?'correct-answer':'incorrect-answer'}>Your answer: {typeof attemptResult.answers[id]==='string'?attemptResult.answers[id] as string:Array.isArray(attemptResult.answers[id])?attemptResult.answers[id].map(i=>q.kind==='practical'?(q.checklistItems||[])[i as number]:q.kind==='matching'?(q.matchingPairs||[])[i as number]?.right:q.options[i as number]).filter(Boolean).join(', '):typeof attemptResult.answers[id]==='number'?q.options[attemptResult.answers[id] as number]:'Not answered'}</p><p>Correct answer: {q.kind==='fill_blank'||q.kind==='image_identification'?q.correctText:q.kind==='practical'?(q.checklistItems||[]).join('; '):q.kind==='matching'?(q.matchingPairs||[]).map(pair=>`${pair.left} Ã¢â€ â€™ ${pair.right}`).join('; '):(q.correctIndices||[q.correctIndex]).filter((i):i is number=>typeof i==='number').map(i=>q.options[i]).filter(Boolean).join(', ')}</p>{q.explanation&&<small>{q.explanation}</small>}</article>})}<div className="event-editor-actions"><span/>{selectedAssessmentActivity.ownerType==='group'&&selectedAssessmentActivity.attempts==='unlimited'&&<button className="outline-button" disabled={finishingAssessment} onClick={finishGroupAssessment}>{finishingAssessment?'FinishingÃ¢â‚¬Â¦':'Finish assessment'}</button>}<button className="primary-button" onClick={()=>{setShowAssessmentAttempt(false);setAttemptResult(null)}}>Close results</button></div></div>:<><div className="assessment-config-strip"><span><Clock3 size={14}/> {Math.floor(attemptSecondsLeft/60)}:{String(attemptSecondsLeft%60).padStart(2,'0')} remaining</span><span>{Object.keys(attemptAnswers).length}/{attemptQuestionOrder.length} answered</span></div><div className="assessment-attempt-questions">{attemptQuestionOrder.map((id,index)=>{const q=attemptQuestions.find(item=>item.id===id);if(!q)return null;return <article className="assessment-attempt-item" key={id}><div className="eyebrow">{q.kind==='practical'||q.kind==='image_identification'?`STATION ${index+1}`:`QUESTION ${index+1}`} Ã‚Â· {q.points} PT{q.points===1?'':'S'}{q.stationDuration?` Ã‚Â· ${q.stationDuration} MIN`:``}</div>{q.stationTitle&&<p className="station-title-label">{q.stationTitle}</p>}<h3>{q.prompt}</h3>{q.stationInstructions&&q.kind==='image_identification'&&<p className="fine-print">{q.stationInstructions}</p>}{['practical','image_identification'].includes(q.kind||'')&&q.imageData&&<img className="assessment-question-image attempt-station-image" src={q.imageData} alt="Station reference"/>}{q.kind==='practical'&&<div className="assessment-answer-options practical-checklist">{q.stationInstructions&&<p>{q.stationInstructions}</p>}{(q.checklistItems||[]).filter(Boolean).length>0?(q.checklistItems||[]).filter(Boolean).map((item,criterionIndex)=><label className="answer-option" key={criterionIndex}><input type="checkbox" checked={Array.isArray(attemptAnswers[id])&&(attemptAnswers[id] as number[]).includes(criterionIndex)} onChange={e=>setAttemptAnswers(current=>{const selected=Array.isArray(current[id])?[...(current[id] as number[])]:[];return {...current,[id]:e.target.checked?[...selected,criterionIndex]:selected.filter(v=>v!==criterionIndex)};})}/>{item}</label>):<label className="answer-option"><input type="checkbox" checked={attemptAnswers[id]==='completed'} onChange={e=>setAttemptAnswers(current=>({...current,[id]:e.target.checked?'completed':''}))}/>I completed this station</label>}</div>}{q.kind==='image_identification'?<label className="event-form-field full">Your identification<input value={typeof attemptAnswers[id]==='string'?attemptAnswers[id] as string:''} onChange={e=>setAttemptAnswers(current=>({...current,[id]:e.target.value}))} placeholder="Type the identified structure or finding"/></label>:q.kind==='fill_blank'?<label className="event-form-field full">Your answer<input value={typeof attemptAnswers[id]==='string'?attemptAnswers[id] as string:''} onChange={e=>setAttemptAnswers(current=>({...current,[id]:e.target.value}))} placeholder="Type your answer"/></label>:q.kind==='matching'?<div className="assessment-answer-options">{(q.matchingLeft||[]).map((left,pairIndex)=><label className="event-form-field full" key={pairIndex}>{left}<select value={Array.isArray(attemptAnswers[id])?String((attemptAnswers[id] as number[])[pairIndex]??''):''} onChange={e=>setAttemptAnswers(current=>{const values=Array.isArray(current[id])?[...(current[id] as number[])]:[];values[pairIndex]=e.target.value===''?-1:Number(e.target.value);return {...current,[id]:values};})}><option value="">Choose a match</option>{(q.matchingChoices||[]).map((choice,choiceIndex)=><option key={choiceIndex} value={choiceIndex}>{choice}</option>)}</select></label>)}</div>:<div className="assessment-answer-options">{q.options.map((option,optionIndex)=><label key={optionIndex} className={(q.kind==='multiple'?(Array.isArray(attemptAnswers[id])&&attemptAnswers[id].includes(optionIndex)):attemptAnswers[id]===optionIndex)?'answer-option selected':'answer-option'}><input type={q.kind==='multiple'?'checkbox':'radio'} name={`answer-${id}`} checked={q.kind==='multiple'?(Array.isArray(attemptAnswers[id])&&attemptAnswers[id].includes(optionIndex)):attemptAnswers[id]===optionIndex} onChange={()=>setAttemptAnswers(current=>({...current,[id]:q.kind==='multiple'?(Array.isArray(current[id])?(current[id] as number[]).includes(optionIndex)?(current[id] as number[]).filter(v=>v!==optionIndex):[...(current[id] as number[]),optionIndex]:[optionIndex]):optionIndex}))}/><span>{String.fromCharCode(65+optionIndex)}.</span>{option}</label>)}</div>}</article>})}</div><div className="event-editor-actions"><span/><button className="outline-button" onClick={()=>{setShowAssessmentAttempt(false);setAttemptStartedAt(null)}}>Exit attempt</button><button className="primary-button" onClick={submitMCQAttempt}>Submit answers</button></div><p className="fine-print">Your answers are submitted to Vault for server-side grading. Keep this page open and submit before the countdown ends; the countdown itself is informational.</p></>}</section></div>}
   {showEventEditor&&<div className="event-editor-backdrop" role="presentation"><section className="event-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="event-editor-title"><div className="event-editor-heading"><div><div className="eyebrow">YOUR CALENDAR</div><h2 id="event-editor-title">{editingEventId?'Edit event':'Add an event'}</h2></div><button className="calendar-icon-button" aria-label="Close" onClick={()=>setShowEventEditor(false)}><X size={18}/></button></div><label className="event-form-field full">Event title<input autoFocus value={eventTitle} onChange={e=>setEventTitle(e.target.value)} placeholder="e.g. Anatomy revision"/></label><div className="event-form-grid"><label className="event-form-field">Date<input type="date" value={eventDate} onChange={e=>setEventDate(e.target.value)}/></label><label className="event-form-field">Category<select value={eventCategory} onChange={e=>setEventCategory(e.target.value as VaultEvent['category'])}>{['Study','Lecture','Practical','Exam','Clinical','Personal','Group'].map(c=><option key={c}>{c}</option>)}</select></label><label className="event-form-field">Starts<input type="time" value={eventStart} onChange={e=>setEventStart(e.target.value)}/></label><label className="event-form-field">Ends<input type="time" value={eventEnd} onChange={e=>setEventEnd(e.target.value)}/></label><label className="event-form-field full">Location <span className="optional-label">Optional</span><input value={eventLocation} onChange={e=>setEventLocation(e.target.value)} placeholder="Venue or online link"/></label><label className="event-form-field full">Notes <span className="optional-label">Optional</span><textarea value={eventNotes} onChange={e=>setEventNotes(e.target.value)} placeholder="Additional detailsÃ¢â‚¬Â¦" rows={3}/></label><label className="event-form-field full">Repeat<select value={eventRecurrence} onChange={e=>setEventRecurrence(e.target.value as 'none'|'weekly')}><option value="none">Does not repeat</option><option value="weekly">Every week</option></select></label><fieldset className="event-form-field full reminder-options-field"><legend>Reminders <span className="optional-label">Choose more than one</span></legend><div className="reminder-options-grid"><label className="reminder-option"><input type="checkbox" checked={eventReminderMinutes.length===0} onChange={()=>setEventReminderMinutes([])}/> No reminder</label>{reminderOptions.map(option=><label className="reminder-option" key={option.value}><input type="checkbox" checked={eventReminderMinutes.includes(option.value)} onChange={e=>setEventReminderMinutes(current=>e.target.checked?[...current.filter(v=>v!==option.value),option.value].sort((a,b)=>a-b):current.filter(v=>v!==option.value))}/>{option.label}</label>)}</div><small className="reminder-help-text">For example, choose 1 day and 2 hours before an examination.</small></fieldset></div><div className="event-editor-actions">{editingEventId&&<button className="delete-event-button" onClick={()=>removeEvent(editingEventId)}>Delete event</button>}<span/><button className="outline-button" onClick={()=>setShowEventEditor(false)}>Cancel</button><button className="primary-button" onClick={commitEvent}>Save event</button></div></section></div>}
   {showCalendarPreferences&&<div className="event-editor-backdrop" role="presentation"><section className="event-editor-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-preferences-title"><div className="event-editor-heading"><div><div className="eyebrow">YOUR PLANNER</div><h2 id="calendar-preferences-title">Calendar preferences</h2></div><button className="calendar-icon-button" aria-label="Close preferences" onClick={()=>setShowCalendarPreferences(false)}><X size={18}/></button></div><div className="calendar-preferences-content"><label className="event-form-field full">Default reminder for new events<select value={defaultReminder} onChange={e=>saveReminderPreferences(remindersEnabled,Number(e.target.value))}><option value={0}>No reminder</option>{reminderOptions.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label><div className="notification-preference-row"><div><b>Browser notifications</b><p>Show reminders while Vault is open, including when this tab is in the background.</p><small>Permission: {notificationPermission}</small></div><button className="outline-button" onClick={requestNotificationPermission} disabled={notificationPermission==='granted'||notificationPermission==='unsupported'}>{notificationPermission==='granted'?'Enabled':notificationPermission==='unsupported'?'Unavailable':'Enable notifications'}</button></div><label className="notification-toggle"><input type="checkbox" checked={remindersEnabled} onChange={e=>saveReminderPreferences(e.target.checked,defaultReminder)}/> Enable event reminders in this browser</label><p className="calendar-reminder-note">Browser reminders require notification permission and Vault to remain open in a browser tab. They are not guaranteed after the browser is fully closed. Google Calendar integration will provide reminders managed by Google when connected.</p></div><div className="event-editor-actions"><span/><button className="primary-button" onClick={()=>setShowCalendarPreferences(false)}>Done</button></div></section></div>}
   {showFinalStageConfirm&&<div className="stage-confirm-backdrop" role="presentation"><section className="stage-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="stage-confirm-title"><div className="confirm-dialog-icon"><ShieldCheck size={22}/></div><div className="eyebrow">FINAL CONFIRMATION</div><h2 id="stage-confirm-title">Confirm your stage change</h2><p>You are changing your primary learning stage from <b>{stage}</b> to <b>{pendingStage}</b>. This will change your default learning environment.</p><p className="confirm-preservation">Your existing learning history and saved resources will remain intact.</p><div className="stage-confirm-actions"><button className="outline-button" onClick={()=>setShowFinalStageConfirm(false)}>Go back</button><button className="primary-button" onClick={openConfirmedStageChange}>Yes, change my stage</button></div></section></div>}
   {notice&&<div className="toast" role="status"><span>{notice}</span><button onClick={()=>setNotice('')} aria-label="Dismiss"><X size={16}/></button></div>}
   <footer className="footer"><span>vault<span className="brand-period">.</span> <span className="footer-sep">Ã‚Â·</span> A space to learn, grow and build together.</span><span>Powered by M.E.E</span></footer>
  </div></section>
  <nav className="mobile-nav">{nav.map(({name,icon:Icon})=><button key={name} onClick={()=>go(name)} className={section===name?'mobile-nav-item active':'mobile-nav-item'}><span className="mobile-nav-icon-wrap"><Icon size={19}/>{name==='Groups'&&pendingGroupRequestCount>0&&<i className="nav-count">{pendingGroupRequestCount}</i>}</span><span>{name}</span></button>)}</nav>
 </main>
}




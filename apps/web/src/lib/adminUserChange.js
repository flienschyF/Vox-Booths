export function validateAdminReason(value) {
 const reason=String(value??'').trim(),length=Array.from(reason).length
 return length<5||length>500?'Enter a reason between 5 and 500 characters.':null
}
export async function saveAdminUserChange(update,id,patch,value) {
 const message=validateAdminReason(value)
 if(message){const error=new Error(message);error.status=422;error.details=[{field:'reason',message}];throw error}
 return update(id,{...patch,reason:String(value).trim()})
}
export const adminUserChangeSignInPath='/login?next='+encodeURIComponent('/admin/users')
export function adminUserChangeError(error) {
 if(error?.status===401)return{message:'Your staff session expired. Sign in again before saving.',signIn:true}
 if(error?.status===403)return{message:'You do not have permission to make this change.'}
 if(error?.status===409&&error?.code==='ACCOUNT_CONFLICT')return{message:'This account change conflicts with the current account state. Review the account and try again.'}
 if(error?.status===422)return{reason:error.details?.find(d=>d.field==='reason')?.message||'Check the reason and try again.'}
 if(error?.status===503)return{message:'Account changes are temporarily unavailable. Please try again later.'}
 return{message:'The change could not be saved. Check your connection and retry.'}
}

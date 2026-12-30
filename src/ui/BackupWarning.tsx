import {useBackupWarning} from '../core/conflictBackup';
import {lang} from '../i18n';
import copy from '../i18n/backup-warning.json';

export const backupWarning=()=>copy[lang];
export function BackupWarning(){
 const failed=useBackupWarning(state=>state.failed);
 return failed?<p role="alert" data-backup-warning>{backupWarning()}</p>:null;
}

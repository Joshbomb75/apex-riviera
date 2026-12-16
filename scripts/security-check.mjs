// Keep detailed scanner output off the public build log.
import {spawnSync} from 'node:child_process'
import {readFileSync, readdirSync} from 'node:fs'
import {join} from 'node:path'

const read=(root,name)=>readFileSync(join(root,name),'utf8')
function requireCheck(ok,message){
  if(!ok)throw Error(message)
}

// Electron comes from the upstream release ZIP, outside package-lock.json.
export function electronVersion(build){
  const version=build.match(/const version='(\d+\.\d+\.\d+)',zip='electron-v'/)?.[1]
  requireCheck(version,'Cannot identify the packaged Electron runtime')
  return version
}

export function checkLock(lock){
  const entries=Object.entries(lock.packages||{}).filter(([path])=>path)
  requireCheck(lock.lockfileVersion===3&&entries.length>0,'Missing dependency inventory')
  for(const [,pkg] of entries){
    requireCheck(pkg.resolved?.startsWith('https://registry.npmjs.org/')&&/^sha512-[A-Za-z0-9+/]{86}==$/.test(pkg.integrity),
      'A locked package lacks registry provenance or SHA-512 integrity')
  }
  return entries.length
}

export function checkNpm(result,count){
  requireCheck(result?.auditReportVersion===2&&result.metadata?.dependencies?.total===count,
    'The npm audit did not cover the locked dependency inventory')
  requireCheck(result.metadata.vulnerabilities?.total===0&&isEmptyRecord(result.vulnerabilities),
    'The dependency audit requires review')
}

function isEmptyRecord(report){
  return report&&typeof report==='object'&&!Array.isArray(report)&&Object.keys(report).length===0
}

export function checkElectron(report){
  requireCheck(isEmptyRecord(report),
    'The runtime advisory check requires review')
}

async function audit(root){
  const count=checkLock(JSON.parse(read(root,'package-lock.json')))
  const version=electronVersion(read(root,'build.mjs'))
  const run=spawnSync('npm',['audit','--json','--package-lock-only','--ignore-scripts','--include=dev',
    '--include=optional','--registry=https://registry.npmjs.org/'],{cwd:root,encoding:'utf8',timeout:120000})
  requireCheck(run.status===0,'The npm audit failed or requires review')
  checkNpm(JSON.parse(run.stdout),count)
  const response=await fetch('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk',{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({electron:[version]}),signal:AbortSignal.timeout(30000)
  })
  requireCheck(response.status===200,'The runtime advisory service is unavailable')
  checkElectron(await response.json())
  console.log('No known advisories returned for',count,'locked packages and Electron',version)
}

// The analysis job can succeed with findings. Inspect the SARIF before
// allowing the build through. Never log individual issues or file locations.
export function checkCodeQL(reports,language){
  let covered=false
  for(const report of reports){
    requireCheck(report?.version==='2.1.0'&&report.runs?.length,'Missing CodeQL results')
    for(const run of report.runs){
      requireCheck(run.tool?.driver?.name==='CodeQL'&&Array.isArray(run.results)&&
        !run.invocations?.some(call=>call.executionSuccessful===false),'Incomplete CodeQL analysis')
      const rules=new Map([run.tool.driver,...(run.tool.extensions||[])].flatMap(tool=>tool.rules||[]).map(rule=>[rule.id,rule]))
      const security=rule=>rule.properties?.['security-severity']!==undefined||rule.properties?.tags?.includes('security')
      for(const rule of rules.values())if(rule.id.startsWith(language+'/')&&security(rule))covered=true
      for(const result of run.results){
        const rule=rules.get(result.ruleId??result.rule?.id)
        requireCheck(rule&&!security(rule),'CodeQL security results require review')
      }
    }
  }
  requireCheck(covered,'Missing language-specific security analysis')
}

if(import.meta.main){
  const [, ,command,root='.',language]=process.argv
  try{
    if(command==='electron')console.log(electronVersion(read(root,'build.mjs')))
    else if(command==='audit')await audit(root)
    else if(command==='codeql'){
      const reports=readdirSync(root).filter(file=>file.endsWith('.sarif')).map(file=>JSON.parse(read(root,file)))
      checkCodeQL(reports,language)
      console.log('CodeQL security checks passed for',language)
    }else throw Error('Expected audit, electron or codeql')
  }catch(error){
    console.error(error instanceof SyntaxError?'Invalid security report':error.message)
    process.exitCode=1
  }
}

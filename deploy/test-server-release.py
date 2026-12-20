"""Exercise deployment rejection and rollback with isolated files and fake services.
No network, Docker daemon, credentials or production database are used.
"""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import shutil
import tarfile
import tempfile
import unittest

SCRIPT = Path(__file__).with_name('server-release.sh').read_text()
SHA = 'a' * 40
RUN = '123-1'
ID = SHA + '-' + RUN

DOCKER = r'''#!/usr/bin/env python3
import json,os,sys,tarfile
from pathlib import Path
a=sys.argv[1:]
root=Path(os.environ['FAKE_ROOT'])
with (root/'calls').open('a') as f: f.write(' '.join(a)+'\n')
if a[:2]==['inspect','-f']: print('sha256:old' if not (root/'new').exists() else 'sha256:new')
elif a[:2]==['inspect','daodaorv-prod-backend']:
 print(json.dumps([{'Type':'volume','Name':'media'+str(i),'Destination':'/app/storage/'+str(i)} for i in range(4)]))
elif a[:2]==['image','inspect'] and '-f' in a: print('sha256:new')
elif a[:1]==['tag']:
 if a[1]=='sha256:old': (root/'new').unlink(missing_ok=True)
 elif a[-1].endswith(':release'): (root/'new').touch()
elif a[:2]==['compose','stop']: (root/'stopped').touch()
elif a[:2]==['compose','up']: (root/'stopped').unlink(missing_ok=True)
elif a[:2]==['compose','run']:
 (root/'migrated').touch()
 if os.environ['SCENARIO'] in ('migration','partial-drop'): sys.exit(41)
elif a[:2]==['exec','-i']:
 assert 'information_schema.tables' in sys.stdin.read()
 if (root/'migrated').exists() and os.environ['SCENARIO']=='unknown': sys.exit(42)
 print(0 if os.environ['SCENARIO']=='compatible-absent' or ((root/'migrated').exists() and os.environ['SCENARIO'] in ('drop-health','partial-drop')) else 1)
elif a[:1]==['exec']: print('CREATE TABLE AccountAddress (id int);')
elif a[:1]==['run']:
 mounts=[a[i+1] for i,x in enumerate(a) if x=='-v']
 backup=next(x[:-8] for x in mounts if x.endswith(':/backup'))
 name=a[a.index('-czf')+1].split('/')[-1]
 with tarfile.open(str(Path(backup)/name),'w:gz'): pass
'''
CURL = r'''#!/usr/bin/env python3
import os,sys
if any('/ready' in a for a in sys.argv):
 print('{"data":{"status":"ready"}}' if os.environ['SCENARIO'] not in ('health','drop-health','unknown','compatible-absent') else '{}')
else: print('wrong-public-version')
'''

@unittest.skipUnless(os.name == 'posix', 'deployment shell integration requires Linux')
class ReleaseFailureTests(unittest.TestCase):
 def run_case(self, scenario):
  with tempfile.TemporaryDirectory() as tmp:
   base=Path(tmp); root=base/'prod'; site=base/'site'; binpath=base/'bin'
   root.mkdir(); binpath.mkdir(); previous=site/'releases'/'bootstrap'; previous.mkdir(parents=True)
   (previous/'index.html').write_text('previous')
   (site/'current').symlink_to(previous)
   (root/'.env').write_text('LOCAL_FIXTURE_ONLY=true\n')
   (root/'docker-compose.yml').write_text('services: {}\n')
   script=base/'release.sh'
   script.write_text(SCRIPT.replace('ROOT=/opt/daodaorv-prod','ROOT='+str(root)).replace('SITE=/www/wwwroot/zulin.daodaorv.com','SITE='+str(site)))
   package=root/'incoming'/ID; front=package/'frontend'; (front/'assets').mkdir(parents=True)
   (front/'version.txt').write_text(SHA); (front/'index.html').write_text('new')
   (front/'assets'/'app.js').write_text('new-app')
   (package/'server-release.sh').write_text(script.read_text())
   source=base/'backend'; (source/'prisma').mkdir(parents=True)
   (source/'package.json').write_text('{}'); (source/'prisma'/'schema.prisma').write_text('// fixture')
   with tarfile.open(package/'backend.tar.gz','w:gz') as tar: tar.add(source,arcname='backend')
   lines=[hashlib.sha256(p.read_bytes()).hexdigest()+'  '+p.relative_to(package).as_posix() for p in package.rglob('*') if p.is_file()]
   (package/'SHA256SUMS').write_text('\n'.join(lines)+'\n')
   if scenario=='checksum': (front/'assets'/'app.js').write_text('corrupt')
   for name,content in [('docker',DOCKER),('curl',CURL),('sleep','#!/bin/sh\nexit 0\n')]:
    p=binpath/name; p.write_text(content); p.chmod(0o755)
   env=dict(os.environ,PATH=str(binpath)+os.pathsep+os.environ['PATH'],FAKE_ROOT=str(root),SCENARIO=scenario)
   result=subprocess.run(['bash',str(script),SHA,RUN],env=env,capture_output=True,text=True,timeout=30)
   self.assertNotEqual(result.returncode,0,result.stdout+result.stderr)
   self.assertEqual((site/'current').resolve(),previous)
   if scenario in ('drop-health','partial-drop','unknown'):
    self.assertTrue((root/'stopped').exists(),result.stderr)
    self.assertIn('AccountAddress',result.stderr)
    self.assertIn('_prisma_migrations',result.stderr)
    calls=(root/'calls').read_text()
    self.assertNotIn('tag sha256:old daodaorv-prod-backend:release',calls)
    self.assertEqual(calls.count('compose up '),0 if scenario=='partial-drop' else 1)
    guard=root/'.account-address-rollback-blocked'
    self.assertEqual(guard.read_text().strip(),str(root/'backups'/ID))
    if scenario=='partial-drop':
     # The first migration dropped the table before replacing the old container.
     (root/'new').unlink(missing_ok=True)
     (root/'calls').write_text('')
     shutil.copytree(package,root/'incoming'/(SHA+'-123-2'))
     env['SCENARIO']='compatible-absent'
     second=subprocess.run(['bash',str(script),SHA,'123-2'],env=env,capture_output=True,text=True,timeout=30)
     self.assertNotEqual(second.returncode,0)
     self.assertIn(str(root/'backups'/ID),second.stderr)
     self.assertTrue((root/'stopped').exists())
     self.assertTrue(guard.exists())
     calls=(root/'calls').read_text()
     self.assertNotIn('tag sha256:old daodaorv-prod-backend:release',calls)
     self.assertEqual(calls.count('compose up '),1)
    return
   self.assertFalse((root/'stopped').exists(),result.stderr)
   self.assertFalse((root/'new').exists(),result.stderr)
   calls=(root/'calls').read_text()
   if scenario=='checksum':
    self.assertNotIn('compose stop',calls)
    self.assertNotIn('build ',calls)
   else:
    self.assertIn('compose stop backend',calls)
    self.assertIn('tag sha256:old daodaorv-prod-backend:release',calls)
    self.assertIn('compose up -d --no-deps --force-recreate backend',calls)
    self.assertTrue((root/'backups'/ID/'production.sql').is_file())
    self.assertEqual(len(list((root/'backups'/ID).glob('media*.tgz'))),4)
 def test_drop_blocks_health_rollback(self): self.run_case('drop-health')
 def test_partial_drop_blocks_rollback(self): self.run_case('partial-drop')
 def test_unknown_schema_blocks_rollback(self): self.run_case('unknown')
 def test_corrupt_package_never_stops_backend(self): self.run_case('checksum')
 def test_migration_failure_restores_application(self): self.run_case('migration')
 def test_compatible_absent_table_restores_application(self): self.run_case('compatible-absent')
 def test_health_failure_restores_application(self): self.run_case('health')
 def test_public_version_failure_restores_both_versions(self): self.run_case('public-version')

if __name__=='__main__': unittest.main()

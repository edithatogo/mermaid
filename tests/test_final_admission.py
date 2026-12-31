"""Production admission rejects incomplete/synthetic state-machine evidence."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

TOOL=Path(__file__).resolve().parents[1] / 'scripts/verify-production-acceptance.py'

class FinalAdmissionTests(unittest.TestCase):
    def call(self,root):
        return subprocess.run([sys.executable,str(TOOL),'--root',str(root),'--diagram','carepath'],
                              capture_output=True,text=True)
    def make_complete_shape_fixture(self, root):
        # This fixture tests the verifier's schema logic, NOT actual browser execution.
        subprocess.run(['git', 'init', '-q', str(root)], check=True)
        subprocess.run(['git', '-C', str(root), 'config', 'user.name', 'Contract Test'], check=True)
        subprocess.run(['git', '-C', str(root), 'config', 'user.email', 'test@example.invalid'], check=True)
        ids=[]
        for phase in ('context','grammar','layout','quality','archive'):
            subprocess.run(['git', '-C', str(root), 'commit', '-q', '--allow-empty', '-m', phase], check=True)
            ids.append(subprocess.run(['git','-C',str(root),'rev-parse','HEAD'],capture_output=True,text=True,check=True).stdout.strip())
        tid='diagram_carepath_20261118_12345678'
        track=f'conductor/tracks/archive/{tid}'
        td=root/track
        td.mkdir(parents=True)
        def write(rel, value):
            file=root/rel
            file.parent.mkdir(parents=True,exist_ok=True)
            file.write_text(json.dumps(value) if isinstance(value,dict) else value)
        metadata={'track_id':tid,'status':'completed','diagramId':'carepath',
                  'phases':dict.fromkeys(('context','grammar','layout','quality'),'completed'),
                  'attempts':dict.fromkeys(('grammar','layout','quality'),1),
                  'commits':[{'phase':p,'commit':s} for p,s in zip(('context','grammar','layout','quality','archive'),ids)]}
        write(f'{track}/metadata.json',metadata)
        fixtures=[{'id':id,'source':'carepath'} for id in ('simple','labelled','unicode')]
        write('packages/mermaid/src/diagrams/carepath/validation/manifest.json',{'browser':{'fixtures':fixtures}})
        measurements={'cells':[{'fixture':f['id'],'look':look,'theme':theme,'nodes':2,'labels':2,'violations':0}
                               for f in fixtures for look in ('classic','handDrawn')
                               for theme in ('default','dark','forest','neutral')],
                      'security':{'categories':dict.fromkeys(('html','javascriptUrl','prototype'),True),
                                  'outcomes':[{'securityLevel':level,'outcome':'rendered',
                                               'configurationInjection':{'polluted':False}}
                                              for level in ('strict','loose')]},
                      'bundle':{'addedBytes':42,'diagramChunks':['chunk-carepath.js']}}
        from importlib.util import spec_from_file_location,module_from_spec
        spec=spec_from_file_location('acceptance',TOOL)
        verifier=module_from_spec(spec);spec.loader.exec_module(verifier)
        for phase,gates in verifier.PHASE_GATES.items():
            reports=[{'schemaVersion':1,'gate':gate,'status':'pass','diagnostics':[],
                      'measurements':measurements if phase=='quality' and gate=='quality' else {},
                      'startedAt':'2026-11-18T08:00:00Z','finishedAt':'2026-11-18T08:00:01Z'}
                     for gate in gates]
            write(f'{track}/attempt-{phase}-1.json',{'schemaVersion':1,'reports':reports})
        prefix='packages/mermaid/src/diagrams/carepath'
        for file in (f'{prefix}/carepathDiagram.ts',f'{prefix}/carepathDb.ts',
                     f'{prefix}/validation/adapter.ts','packages/mermaid/src/docs/syntax/carepath.md',
                     '.changeset/conductor-carepath.md'):
            write(file,'// committed acceptance fixture bytes\n')
        write('conductor/capabilities.json',{'diagrams':{'carepath':{'track':track}}})
        for phase,contents in (('baseline','baseline artifact'),('candidate','candidate artifact')):
            dest=f'dist/{phase}.js'
            write(dest,contents)
            write(f'conductor/.runtime/{tid}/{phase}/bundle-snapshot.json',
                  {'outputs':{dest:{'bytes':len(contents.encode()),'sha256':hashlib.sha256(contents.encode()).hexdigest()}}})
        # A complete structural fixture commits its source evidence. The
        # auditor does not treat fixtures as real gate execution, but it must
        # reject untracked source even when all JSON reports are fabricated.
        subprocess.run(['git', '-C', str(root), 'add', '-A'], check=True)
        subprocess.run(['git', '-C', str(root), 'commit', '-q', '-m', 'archive-source'], check=True)
        archived_sha = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True).strip()
        metadata['commits'][-1]['commit'] = archived_sha
        write(f'{track}/metadata.json', metadata)
        subprocess.run(['git', '-C', str(root), 'add', '-A'], check=True)
        subprocess.run(['git', '-C', str(root), 'commit', '-q', '-m', 'record-final-receipt'], check=True)
        return track

    def test_complete_consistent_contract_fixture_passes_structural_audit(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            self.make_complete_shape_fixture(root)
            result=self.call(root)
            self.assertEqual(result.returncode,0,result.stdout)
            self.assertEqual(json.loads(result.stdout)['status'],'pass')

    def test_mutated_bundle_artifact_invalidates_structural_admission(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            self.make_complete_shape_fixture(root)
            (root/'dist/candidate.js').write_text('tampered')
            result=self.call(root)
            self.assertEqual(result.returncode,2)
            self.assertTrue(any('changed' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_wrong_shape_capability_registry_cannot_silently_pass(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            self.make_complete_shape_fixture(root)
            (root/'conductor/capabilities.json').write_text('[]')
            result=self.call(root)
            self.assertEqual(result.returncode,2)
            self.assertTrue(any('Invalid JSON' in b for b in json.loads(result.stdout)['blockers']))

    def test_nonfinite_bundle_budget_cannot_be_accepted(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            p=root/track/'attempt-quality-1.json'
            report=json.loads(p.read_text())
            report['reports'][-1]['measurements']['bundle']['addedBytes']=float('nan')
            p.write_text(json.dumps(report))
            result=self.call(root)
            self.assertEqual(result.returncode,2)
            self.assertTrue(any('bundle' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_no_generated_track_is_not_a_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            r=self.call(tmp)
            self.assertEqual(r.returncode,2)
            self.assertEqual(json.loads(r.stdout)['status'],'blocked')

    def test_uncommitted_production_files_cannot_pass_on_empty_commit_receipts(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            self.make_complete_shape_fixture(root)
            (root/'packages/mermaid/src/diagrams/carepath/carepathDiagram.ts').write_text('modified without commit\n')
            result = self.call(root)
            self.assertEqual(result.returncode, 2, result.stdout)
            self.assertTrue(any('tracked' in issue.lower() for issue in json.loads(result.stdout)['blockers']))

    def test_out_of_order_phase_commits_must_not_pass_ancestry_check(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            track = self.make_complete_shape_fixture(root)
            metadata_path = root/track/'metadata.json'
            meta = json.loads(metadata_path.read_text())
            old_context = meta['commits'][0]['commit']
            subprocess.run(['git','-C',str(root),'checkout','-q','-b','unrelated',old_context],check=True)
            subprocess.run(['git','-C',str(root),'commit','-q','--allow-empty','-m','unrelated'],check=True)
            unrelated = subprocess.check_output(['git','-C',str(root),'rev-parse','HEAD'],text=True).strip()
            # Returned to the original final commit so all production files still exist.
            subprocess.run(['git','-C',str(root),'checkout','-q','-'],check=True)
            meta['commits'][1]['commit'] = unrelated
            metadata_path.write_text(json.dumps(meta))
            result = self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('ancestry' in issue.lower() for issue in json.loads(result.stdout)['blockers']))

    def test_completed_metadata_alone_is_not_a_pass(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            p=root/'conductor/tracks/archive/diagram_carepath_20261118_12345678'
            p.mkdir(parents=True)
            (p/'metadata.json').write_text(json.dumps({'track_id':p.name,'diagramId':'carepath',
                 'status':'completed','phases':{'context':'completed','grammar':'completed',
                 'layout':'completed','quality':'completed'},'attempts':{'grammar':1,'layout':1,'quality':1},
                 'commits':[]}))
            r=self.call(root)
            self.assertEqual(r.returncode,2)
            self.assertTrue(any('commit' in x.lower() for x in json.loads(r.stdout)['blockers']))

    def test_incomplete_browser_reports_fail_even_with_phases_marked_done(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)
            p=root/'conductor/tracks/archive/diagram_carepath_20261118_12345678'
            p.mkdir(parents=True)
            (p/'metadata.json').write_text(json.dumps({'track_id':p.name,'diagramId':'carepath',
                 'status':'completed','phases':dict.fromkeys(('context','grammar','layout','quality'),'completed'),
                 'attempts':{'grammar':1,'layout':1,'quality':1},
                 'commits':[{'phase':name,'commit':'a'*40} for name in ('context','grammar','layout','quality','archive')]}))
            (p/'attempt-quality-1.json').write_text(json.dumps({'schemaVersion':1,'reports':[{'gate':'quality','status':'pass','diagnostics':[],'measurements':{}}]}))
            r=self.call(root)
            self.assertEqual(r.returncode,2)
            self.assertTrue(any('quality' in x.lower() for x in json.loads(r.stdout)['blockers']))

if __name__=='__main__':unittest.main()

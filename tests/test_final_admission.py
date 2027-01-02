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
    def make_complete_shape_fixture(self, root, omit_expected_labels_for=None):
        # This fixture tests the verifier's schema logic, NOT actual browser execution.
        subprocess.run(['git', 'init', '-q', str(root)], check=True)
        subprocess.run(['git', '-C', str(root), 'config', 'user.name', 'Contract Test'], check=True)
        subprocess.run(['git', '-C', str(root), 'config', 'user.email', 'test@example.invalid'], check=True)
        fixture_source = 'packages/mermaid/src/diagrams/carepath/carepathDb.ts'
        fixture_content = '// committed acceptance fixture bytes\n'
        initial = root / fixture_source
        initial.parent.mkdir(parents=True)
        initial.write_text(fixture_content)
        subprocess.run(['git', '-C', str(root), 'add', '.'], check=True)
        subprocess.run(['git', '-C', str(root), 'commit', '-qm', 'Fixture source'], check=True)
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
                  'specificationHash':hashlib.sha256(b'Structural admission fixture.').hexdigest(),
                  'phases':dict.fromkeys(('context','grammar','layout','quality'),'completed'),
                  'attempts':dict.fromkeys(('grammar','layout','quality'),1),
                  'commits':[{'phase':p,'commit':s} for p,s in zip(('context','grammar','layout','quality','archive'),ids)]}
        write(f'{track}/metadata.json',metadata)
        fixture_labels={'simple':['Input','Output'], 'labelled':['Repeated','Repeated','Tail'],
                        'unicode':['Literal ¶ß marker','First lineSecond line']}
        fixtures=[{'id':id,'source':'carepath',
                   **({'expectedLabels':labels} if id != omit_expected_labels_for else {})}
                  for id,labels in fixture_labels.items()]
        write('packages/mermaid/src/diagrams/carepath/validation/manifest.json',{'browser':{'fixtures':fixtures}})
        measurements={'cells':[{'fixture':f['id'],'look':look,'theme':theme,'nodes':2,
                                'labels':len(fixture_labels[f['id']]),'labelTexts':fixture_labels[f['id']],
                                'violations':0}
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
            provider = f'provider-{phase}-1'
            source_digest = hashlib.sha256(fixture_content.encode()).hexdigest()
            request = {'schemaVersion':1,'diagramId':'carepath','stage':phase,
                       'specification':'Structural admission fixture.',
                       'currentFiles':[{'path':fixture_source,'content':fixture_content,'sha256':source_digest}]}
            response = {'summary':'Protocol fixture; not a real provider call.',
                        'files':[{'path':fixture_source,'content':fixture_content,'previousSha256':source_digest}]}
            write(f'{track}/{provider}/request.json',request)
            write(f'{track}/{provider}/response.json',response)
            request_hash = hashlib.sha256((td/provider/'request.json').read_bytes()).hexdigest()
            response_hash = hashlib.sha256((td/provider/'response.json').read_bytes()).hexdigest()
            receipt = {'schemaVersion':1,'status':'response_received','diagramAccepted':False,
                       'diagramId':'carepath','stage':phase,'requestSha256':request_hash,
                       'responseSha256':response_hash,'startedAt':'2026-11-18T07:59:58Z',
                       'finishedAt':'2026-11-18T07:59:59Z','provider':{'kind':'command','executable':'fixture'}}
            write(f'{track}/{provider}/receipt.json',receipt)
            binding = {'directory':provider,'requestSha256':request_hash,'responseSha256':response_hash,
                       'receiptSha256':hashlib.sha256((td/provider/'receipt.json').read_bytes()).hexdigest()}
            write(f'{track}/attempt-{phase}-1.json',{'schemaVersion':1,'provider':binding,'reports':reports})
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

    def test_each_production_fixture_requires_declared_exact_labels(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            self.make_complete_shape_fixture(root,omit_expected_labels_for='unicode')
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('expectedLabels' in b for b in json.loads(result.stdout)['blockers']))

    def test_quality_label_corruption_cannot_pass_with_positive_counts_and_zero_violations(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            file=root/track/'attempt-quality-1.json'
            record=json.loads(file.read_text())
            cell=next(cell for cell in record['reports'][-1]['measurements']['cells']
                      if cell['fixture']=='unicode')
            cell['labelTexts'][0]='Literal ; marker'
            file.write_text(json.dumps(record))
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('label' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_quality_label_multiplicity_cannot_be_reduced_to_a_set(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            file=root/track/'attempt-quality-1.json'
            record=json.loads(file.read_text())
            cell=next(cell for cell in record['reports'][-1]['measurements']['cells']
                      if cell['fixture']=='labelled')
            cell['labelTexts']=['Repeated','Tail','Tail']
            file.write_text(json.dumps(record))
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('label' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_missing_quality_label_measurement_cannot_pass(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            file=root/track/'attempt-quality-1.json'
            record=json.loads(file.read_text())
            del record['reports'][-1]['measurements']['cells'][0]['labelTexts']
            file.write_text(json.dumps(record))
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('label' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_quality_label_measurements_may_have_a_different_dom_order(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            file=root/track/'attempt-quality-1.json'
            record=json.loads(file.read_text())
            for cell in record['reports'][-1]['measurements']['cells']:
                cell['labelTexts'].reverse()
            file.write_text(json.dumps(record))
            result=self.call(root)
            self.assertEqual(result.returncode,0,result.stdout)

    def test_missing_provider_execution_binding_cannot_pass(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            file=root/track/'attempt-layout-1.json'
            report=json.loads(file.read_text())
            del report['provider']
            file.write_text(json.dumps(report))
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('provider' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_provider_response_byte_drift_invalidates_admission(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            file=root/track/'provider-quality-1/response.json'
            file.write_text(file.read_text()+'\n')
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('provider' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_a_provider_reply_cannot_postdate_the_gates_it_claims(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            receipt=root/track/'provider-grammar-1/receipt.json'
            payload=json.loads(receipt.read_text())
            payload['finishedAt']='2026-11-18T08:01:00Z'
            receipt.write_text(json.dumps(payload))
            attempt=root/track/'attempt-grammar-1.json'
            report=json.loads(attempt.read_text())
            report['provider']['receiptSha256']=hashlib.sha256(receipt.read_bytes()).hexdigest()
            attempt.write_text(json.dumps(report))
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('provider' in b.lower() for b in json.loads(result.stdout)['blockers']))

    def test_rehashed_provider_proposal_must_still_match_its_phase_commit(self):
        with tempfile.TemporaryDirectory() as td:
            root=Path(td)
            track=self.make_complete_shape_fixture(root)
            response=root/track/'provider-layout-1/response.json'
            payload=json.loads(response.read_text())
            payload['files'][0]['content']='export const different = true;\n'
            response.write_text(json.dumps(payload))
            response_hash=hashlib.sha256(response.read_bytes()).hexdigest()
            receipt=root/track/'provider-layout-1/receipt.json'
            contents=json.loads(receipt.read_text())
            contents['responseSha256']=response_hash
            receipt.write_text(json.dumps(contents))
            attempt=root/track/'attempt-layout-1.json'
            record=json.loads(attempt.read_text())
            record['provider']['responseSha256']=response_hash
            record['provider']['receiptSha256']=hashlib.sha256(receipt.read_bytes()).hexdigest()
            attempt.write_text(json.dumps(record))
            result=self.call(root)
            self.assertEqual(result.returncode,2,result.stdout)
            self.assertTrue(any('differs from its phase commit' in b for b in json.loads(result.stdout)['blockers']))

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

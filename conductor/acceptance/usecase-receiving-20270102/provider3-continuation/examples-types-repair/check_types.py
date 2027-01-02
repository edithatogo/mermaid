"""Bounded post-recovery examples checks; not native production acceptance."""
from pathlib import Path
import datetime
import hashlib
import json
import shutil
import subprocess
import tempfile
import time

SOURCE = Path('/workspace/scratch/3ba0dbd6c5e0/mermaid-receiving')
DEPS = Path('/workspace/scratch/3ba0dbd6c5e0/mermaid-usecase')
OUT = Path(__file__).resolve().parent
BASE = '26e60f10c7b397aa5f18f2154ef376097834ef4c'
TEMP = Path(tempfile.mkdtemp(prefix='mermaid-examples-types-recovered-'))
TSC = DEPS / 'node_modules/.bin/tsc'

def digest(data):
    return hashlib.sha256(data).hexdigest()

def run(name, root, args):
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    before = time.monotonic()
    process = subprocess.run([str(TSC), *args], cwd=root, capture_output=True,
                             text=True, timeout=60)
    record = {'name': name, 'startedAt': started, 'elapsedSeconds': time.monotonic()-before,
              'cwd': str(root), 'argv': [str(TSC), *args], 'exitCode': process.returncode,
              'stdout': process.stdout, 'stderr': process.stderr}
    (OUT / (name+'.json')).write_text(json.dumps(record, indent=2)+'\n')
    return record

def setup(name):
    root = TEMP / name
    root.mkdir()
    for path in ('package.json', 'tsconfig.json', 'packages/examples/package.json',
                 'packages/examples/tsconfig.json',
                 'packages/mermaid/src/tests/structuralSvg.ts'):
        target = root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(subprocess.check_output(['git','show',BASE+':'+path], cwd=SOURCE))
    shutil.copytree(SOURCE/'packages/examples/src', root/'packages/examples/src')
    (root/'node_modules').symlink_to(DEPS/'node_modules', target_is_directory=True)
    dependency_root = DEPS/'packages/examples/node_modules'
    if dependency_root.is_dir():
        (root/'packages/examples/node_modules').symlink_to(dependency_root, target_is_directory=True)
    return root

baseline = setup('baseline')
candidate = setup('candidate')
red = run('typescript-original-red', baseline,
          ['-p','packages/examples/tsconfig.json','--emitDeclarationOnly'])
assert red['exitCode'] != 0 and 'TS6059' in red['stdout'], red
for path in ('packages/examples/tsconfig.json','packages/examples/tsconfig.build.json'):
    (candidate/path).write_bytes((SOURCE/path).read_bytes())
checked = run('typescript-candidate-all-source', candidate,
              ['-p','packages/examples/tsconfig.json','--noEmit'])
assert 'TS6059' not in checked['stdout'], checked
listed = run('typescript-candidate-file-list', candidate,
             ['-p','packages/examples/tsconfig.json','--listFilesOnly'])
all_sources = sorted(str(p.relative_to(candidate)) for p in (candidate/'packages/examples/src').rglob('*.ts'))
for path in all_sources:
    assert str(candidate/path) in listed['stdout'], path
production = run('typescript-production-declarations', candidate,
                 ['-p','packages/examples/tsconfig.build.json','--emitDeclarationOnly'])
assert production['exitCode'] == 0, production
baseline_declarations = {str(p.relative_to(baseline/'packages/examples/dist')):digest(p.read_bytes())
                         for p in (baseline/'packages/examples/dist').rglob('*.d.ts')
                         if not p.name.endswith('.spec.d.ts')}
candidate_declarations = {str(p.relative_to(candidate/'packages/examples/dist')):digest(p.read_bytes())
                          for p in (candidate/'packages/examples/dist').rglob('*.d.ts')}
assert candidate_declarations == baseline_declarations
test = candidate/'packages/examples/src/example.spec.ts'
original = test.read_bytes()
test.write_bytes(original+b'\nconst deliberateTypeError: number = "not a number";\n')
negative = run('typescript-existing-test-negative-control', candidate,
              ['-p','packages/examples/tsconfig.json','--noEmit'])
assert negative['exitCode'] != 0 and 'TS2322' in negative['stdout'], negative
test.write_bytes(original)
assert digest(test.read_bytes()) == digest(original)
summary = {
    'schemaVersion':1, 'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
    'kind':'New post-recovery bounded diagnostics; not reconstructed historical receipts',
    'sourceCommit':BASE, 'temporaryRoot':str(TEMP), 'allExamplesSourcesChecked':len(all_sources),
    'checkedSourcePaths':all_sources, 'productionDeclarationCount':len(candidate_declarations),
    'productionDeclarationsMatchOriginalEmission':True,
    'originalEmissionExitedNonzero':True, 'originalEmissionIsNotAccepted':True,
    'originalTypeBoundaryFailureReproduced':True, 'candidateTypeBoundaryFailureAbsent':True,
    'allSourceExitCode':checked['exitCode'],
    'allSourceLimitation':'Missing genuine Mermaid declarations remain; native prepare builds them before examples. No full all-source GREEN claimed.' if checked['exitCode'] else None,
    'productionEmissionExitCode':production['exitCode'],
    'deliberateExistingTestErrorDetected':True, 'testRestoredSha256':digest(test.read_bytes()),
    'declarations':candidate_declarations, 'nativeAcceptance':False,
    'sourceHashes':{p:digest((SOURCE/p).read_bytes()) for p in (
        '.build/types.ts','packages/examples/tsconfig.json','packages/examples/tsconfig.build.json',
        'packages/mermaid/src/tests/structuralSvg.ts','packages/examples/src/example.spec.ts')},
}
(OUT/'summary.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps({k:v for k,v in summary.items() if k not in ('checkedSourcePaths','declarations','sourceHashes')},indent=2))

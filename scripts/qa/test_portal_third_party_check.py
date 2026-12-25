import json
import pathlib
import tempfile
import unittest
import zipfile
from portal_third_party_check import verify_dir, verify_zip, sha


class NoticesTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name)/'build'
        self.root.mkdir()
        key='node_modules/react'; version='1.2.3'
        self.notice='third-party/licenses/'+sha((key+'@'+version).encode())[:24]+'/LICENSE'
        self.chunk='assets/index-a.js'
        self.write(self.notice,b'Original license\n')
        self.write(self.chunk,b'game code')
        self.manifest={'schema':1,'target':'gamepix','packages':[{'key':key,'name':'react','version':version,'license':'MIT','files':[{'file':self.notice,'sha256':sha(b'Original license\n'),'bytes':17}]}],'chunks':[{'file':self.chunk,'sha256':sha(b'game code'),'packages':[key]}]}
        self.save()

    def write(self,name,data):
        p=self.root/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)

    def save(self):
        self.write('third-party/manifest.json',json.dumps(self.manifest).encode())

    def zip(self,extra=None):
        path=pathlib.Path(self.tmp.name)/'test.zip'
        with zipfile.ZipFile(path,'w') as z:
            for p in self.root.rglob('*'):
                if p.is_file(): z.write(p,p.relative_to(self.root).as_posix())
            if extra: z.writestr(extra,b'other')
        return path

    def test_directory_and_zip(self):
        self.assertEqual(verify_dir(self.root,'gamepix'),self.manifest)
        self.assertEqual(verify_zip(self.zip(),'gamepix'),self.manifest)

    def test_missing_or_modified_license(self):
        self.write(self.notice,b'Modified license\n')
        with self.assertRaisesRegex(ValueError,'Notice integrity'): verify_dir(self.root,'gamepix')
        (self.root/self.notice).unlink()
        with self.assertRaisesRegex(ValueError,'missing notice'): verify_dir(self.root,'gamepix')

    def test_wrong_target_or_missing_manifest(self):
        with self.assertRaisesRegex(ValueError,'Wrong manifest'): verify_dir(self.root,'itchio')
        (self.root/'third-party/manifest.json').unlink()
        with self.assertRaisesRegex(ValueError,'Missing third-party'): verify_dir(self.root,'gamepix')

    def test_modified_or_unlisted_chunk(self):
        self.write(self.chunk,b'altered code')
        with self.assertRaisesRegex(ValueError,'JS chunk integrity'): verify_dir(self.root,'gamepix')
        self.write(self.chunk,b'game code')
        with self.assertRaisesRegex(ValueError,'JS chunk inventory'): verify_zip(self.zip('assets/unlisted.js'),'gamepix')

    def test_unknown_dependency_or_extra_notice(self):
        self.manifest['chunks'][0]['packages']=['node_modules/other'];self.save()
        with self.assertRaisesRegex(ValueError,'Unknown dependency'): verify_dir(self.root,'gamepix')
        self.manifest['chunks'][0]['packages']=['node_modules/react'];self.save()
        with self.assertRaisesRegex(ValueError,'Unexpected or missing'): verify_zip(self.zip('third-party/unlisted.txt'),'gamepix')

    def test_path_traversal(self):
        with self.assertRaisesRegex(ValueError,'Unsafe path'): verify_zip(self.zip('../bad'),'gamepix')


if __name__=='__main__': unittest.main()

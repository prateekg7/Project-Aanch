import unittest
from backend.areas import registry
from backend.seed import seed
from backend.domain import apply
from backend.domain_common import DomainError
from backend.api import identity
from backend.field import listings


class FieldTests(unittest.TestCase):
    def setUp(self):
        self.now = 2000000
        self.s = seed(registry()["delhi"], self.now)

    def act(self,path,role="COORDINATOR",user="desk",**body):
        return apply(self.s,path,body,role,user,self.now)

    def test_approval_is_scoped_and_audited(self):
        claims={"sub":"v","token_use":"id","email_verified":"true"}
        context={"authorizer":{"jwt":{"claims":claims}}}
        self.assertEqual(identity(context,{},"COORDINATOR RUNNER"),("APPLICANT","v"))
        row=self.act("/volunteer","APPLICANT","v",action="apply",name="Sam",
                     vehicle="HATCHBACK",availability="Morning")["application"]
        with self.assertRaises(DomainError):
            self.act("/warroom/state","APPLICANT","v")
        with self.assertRaises(DomainError):
            self.act("/volunteer/review",user="v",id=row["id"],decision="approved")
        self.act("/volunteer/review",id=row["id"],decision="approved")
        self.assertNotIn("applications",self.act("/warroom/state","APPLICANT","v")["field"])
        with self.assertRaises(DomainError):
            apply(seed(registry()["delhi"],self.now),"/runner/my-lease",{},"APPLICANT","v",self.now)
        self.act("/volunteer/review",id=row["id"],decision="revoked")
        with self.assertRaises(DomainError):
            self.act("/runner/my-lease","APPLICANT","v")
        self.assertEqual(len(self.s["decisions"]),2)

    def test_return_does_not_close_newer_shift(self):
        self.act("/duty",action="start",name="North desk")
        contact=self.s["duty"]["desk"]["id"]
        def start():
            self.act("/checkin","RUNNER","r",runner="R1",contact=contact,action="start",due=self.now+120)
            return self.s["checkins"]["r"]["id"]
        old=start()
        with self.assertRaises(DomainError):
            self.act("/duty",action="end")
        for _ in range(2):
            self.act("/checkin","RUNNER","r",action="safe",id=old)
        new=start()
        with self.assertRaises(DomainError):
            self.act("/checkin","RUNNER","r",action="safe",id=old)
        self.assertIsNone(self.act("/warroom/state","RUNNER","r2")["field"]["checkin"])
        self.now+=121
        self.act("/checkin/resolve",id=new)
        self.assertFalse(self.s["checkins"])

    def test_entrance_conflict_requires_second_review_and_expires(self):
        site=next(k for k,r in listings().items() if r["city"]=="Delhi" and r["lat"])
        ref=listings()[site]
        def propose():
            self.act("/entrances/propose","RUNNER","r",site=site,landmark="Public gate",
                     lat=ref["lat"],lng=ref["lng"],stepFree="Unknown",service="Shelter",
                     until=self.now+3600,confirmed=True)
            return dict(action="verify",site=site,id=self.s["suggestions"][site]["id"],confirmed=True)
        def public():
            return self.act("/entrances","CITIZEN")["entrances"]
        body=propose()
        self.assertFalse(public())
        self.act("/entrances/review",**body)
        self.assertNotIn("by", public()[0])
        self.act("/entrances/closed","CITIZEN",site=site,id=body["id"])
        self.assertTrue(public()[0]["disputed"])
        self.act("/entrances/review",site=site,id=body["id"],action="close",confirmed=True)
        self.assertFalse(public())
        second=propose()
        self.assertTrue(self.act("/entrances/review",**second)["second"])
        self.assertFalse(public())
        with self.assertRaises(DomainError):
            self.act("/entrances/review",**second)
        self.act("/entrances/review",user="desk2",**second)
        self.assertTrue(public())
        self.now+=3600
        self.assertFalse(public())

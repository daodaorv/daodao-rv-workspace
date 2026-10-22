import java.sql.*;

/** Publishes only the existing isolated vehicle fixture for HTTP acceptance. */
public final class SeedVehiclePublicHttpData {
    public static void main(String[] args) throws Exception {
        if (args.length < 4) throw new IllegalArgumentException("host port database user [password]");
        String url="jdbc:mysql://"+args[0]+":"+args[1]+"/"+args[2]+"?useUnicode=true&characterEncoding=utf8&useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true";
        String password=args.length>=5?args[4]:"";
        try(Connection c=DriverManager.getConnection(url,args[3],password);PreparedStatement p=c.prepareStatement("UPDATE vehicle_public_profile SET status='published',gallery_json=JSON_ARRAY('gallery-1'),equipment_json=JSON_ARRAY('冰箱'),features_json=JSON_ARRAY('适合家庭出行'),services_json=JSON_ARRAY('基础服务'),rich_content_json=JSON_OBJECT('schema','daodaorv.rich-content','blocks',JSON_ARRAY()),seats=4,basic_insurance=100.00 WHERE vehicle_id=5")){if(p.executeUpdate()!=1)throw new IllegalStateException("vehicle public profile fixture missing");System.out.println("VEHICLE_PUBLIC_HTTP_FIXTURE_PASS publicCode=vehicle-5 vehicleId=5");}
    }
}
